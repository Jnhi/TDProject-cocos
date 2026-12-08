import {
    _decorator,
    Button,
    Camera,
    Component,
    director,
    error,
    EventTouch,
    find,
    input,
    Input,
    instantiate,
    Label,
    log,
    Node,
    Vec2,
    Vec3,
} from 'cc';
import { BuildSpot } from './BuildSpot';
import { CameraController } from './CameraController';
import { Enemy } from './Enemy';
import { Tower } from './Tower';
import {
    BOSS_CONFIG,
    COIN_DROP_CONFIG,
    ENEMY_CONFIGS,
    FORMATION_COLUMNS,
    FORMATION_LANE_SPACING,
    FORMATION_ROW_SPACING,
    PATH_NODE_NAMES,
    TOWER_MAX_LEVEL,
    TOWER_NAMES,
    WAVE_CONFIGS,
    getTowerLevelConfig,
    getTowerRefund,
    getTowerUpgradeCost,
    getWaveReward,
} from './GameConfig';
import type { EnemyType, TowerConfig, TowerLevel, TowerType } from './GameConfig';
import { AssetLibrary } from './core/AssetLibrary';
import { GameSessionState } from './core/GameSessionState';
import type { BattleContext } from './core/BattleContext';
import { CoinDropEffect } from './effects/CoinDropEffect';
import { EnemyHealthBar } from './effects/EnemyHealthBar';
import { ExplosionEffect } from './effects/ExplosionEffect';
import { canBuildTower, canRecycleTower, canUpgradeTower } from './logic/TowerRules';
import { EconomyService } from './services/EconomyService';
import { PrefabCatalog } from './services/PrefabCatalog';
import { CombatSystem } from './systems/CombatSystem';
import { SoundLayer } from './systems/SoundLayer';
import { WaveDirector } from './systems/WaveDirector';
import { SCENE_PATHS, UI_PATHS } from './ui/UiPaths';
import { HudView } from './views/HudView';
import { MessageDialogView } from './views/MessageDialogView';
import { TowerChoosePanelView } from './views/TowerChoosePanelView';
import { TowerDetailPanelView } from './views/TowerDetailPanelView';
import type { TowerDetailViewData } from './views/TowerDetailPanelView';

const { ccclass, property } = _decorator;

/** 快进按钮的循环档位。 */
const SPEED_STEPS = [1, 2, 3] as const;

/**
 * 游戏总控（编排层）。
 *
 * 职责边界：
 * - EconomyService / GameSessionState / TowerRules：纯逻辑；
 * - HudView / TowerChoosePanelView / TowerDetailPanelView / MessageDialogView：UI；
 * - AssetLibrary / PrefabCatalog / SoundLayer：资源与音效；
 * - CombatSystem / WaveDirector / 实体组件：战斗；
 * - GameManager：只负责生命周期、依赖装配与事件编排。
 *
 * 同时实现 BattleContext，作为实体访问战斗能力的统一入口。
 */
@ccclass('GameManager')
export class GameManager extends Component implements BattleContext {
    public static instance: GameManager | null = null;

    // ===================== 编辑器绑定（保留场景序列化兼容） =====================
    @property(Label)
    private coinLabel: Label | null = null;

    @property(Label)
    private hpLabel: Label | null = null;

    @property(Label)
    private waveLabel: Label | null = null;

    @property(Camera)
    private gameCamera: Camera | null = null;

    // ===================== 对外状态（委托给服务/状态机） =====================
    public get coins(): number {
        return this.economy.coins;
    }

    public get castleHp(): number {
        return this.economy.castleHp;
    }

    public get isGameOver(): boolean {
        return this.session.isGameOver;
    }

    public get isCompleted(): boolean {
        return this.session.isCompleted;
    }

    // ===================== 服务、系统与视图 =====================
    private readonly assets = new AssetLibrary();
    private readonly prefabs = new PrefabCatalog(this.assets);
    private readonly economy = new EconomyService();
    private readonly session = new GameSessionState();
    private readonly combat = new CombatSystem(this);
    private waveDirector: WaveDirector | null = null;
    private cameraController: CameraController | null = null;
    private hudView: HudView | null = null;
    private choosePanel: TowerChoosePanelView | null = null;
    private detailPanel: TowerDetailPanelView | null = null;
    private messageDialog: MessageDialogView | null = null;

    // ===================== 场景状态 =====================
    private readonly buildSpots: BuildSpot[] = [];
    private selectedBuildSpot: BuildSpot | null = null;
    private path: Vec3[] = [];
    private enemyRoot: Node | null = null;
    private projectileRoot: Node | null = null;
    private coinRoot: Node | null = null;
    private coinEffect: CoinDropEffect | null = null;
    private explosionRoot: Node | null = null;
    private explosionEffect: ExplosionEffect | null = null;
    private speedIndex = 0;
    private speedScale = 1;
    private originalTick: typeof director.tick | null = null;

    protected onLoad(): void {
        GameManager.instance = this;
        this.installTimeScale();

        this.resolveHud();
        this.resolveViews();
        this.setupBuildSpots();
        this.bindInput();
        SoundLayer.instance.init();

        if (!this.resolvePath()) {
            return;
        }

        this.createRuntimeRoots();
        this.createWaveDirector();
        this.updateUi();
        void this.loadGameAssets();
    }

    protected onDestroy(): void {
        this.unbindInput();
        this.restoreTimeScale();
        this.assets.releaseAll();
        if (GameManager.instance === this) {
            GameManager.instance = null;
        }
    }

    // ===================== 初始化 =====================

    /** 查找并缓存 HUD Label（编辑器绑定优先，路径查找兜底）。 */
    private resolveHud(): void {
        this.coinLabel = this.coinLabel || find(UI_PATHS.coinLabel)?.getComponent(Label) || null;
        this.hpLabel = this.hpLabel || find(UI_PATHS.hpLabel)?.getComponent(Label) || null;
        this.waveLabel = this.waveLabel || find(UI_PATHS.waveLabel)?.getComponent(Label) || null;
    }

    /** 创建视图对象，UI 细节全部留在 views 层。 */
    private resolveViews(): void {
        this.gameCamera = this.gameCamera || find(SCENE_PATHS.gameCamera)?.getComponent(Camera) || null;
        this.cameraController = this.cameraController || this.gameCamera?.getComponent(CameraController) || null;

        this.hudView = new HudView(
            this.coinLabel,
            this.hpLabel,
            this.waveLabel,
            find(UI_PATHS.fastButton)?.getComponent(Button) || null,
            find(UI_PATHS.fastLabel)?.getComponent(Label) || null,
        );
        this.hudView.initializeControls(() => this.cycleSpeed());

        this.choosePanel = new TowerChoosePanelView(
            find(UI_PATHS.chooseTowerPanel),
            find(UI_PATHS.chooseLayout),
            find(UI_PATHS.chooseCloseBtn)?.getComponent(Button) || null,
            find(UI_PATHS.chooseTipLabel)?.getComponent(Label) || null,
            (towerType) => this.tryBuildTower(towerType),
        );
        this.choosePanel.initialize();

        this.detailPanel = new TowerDetailPanelView(
            find(UI_PATHS.towerDetailPanel),
            find(UI_PATHS.towerDetailCloseBtn)?.getComponent(Button) || null,
            find(UI_PATHS.towerDetailTipLabel)?.getComponent(Label) || null,
            find(UI_PATHS.towerUpgradeBtn)?.getComponent(Button) || null,
            find(UI_PATHS.towerUpgradeCostLabel)?.getComponent(Label) || null,
            find(UI_PATHS.towerUpgradeAtkLabel)?.getComponent(Label) || null,
            find(UI_PATHS.towerUpgradeRangeLabel)?.getComponent(Label) || null,
            find(UI_PATHS.towerUpgradeLvLabel)?.getComponent(Label) || null,
            find(UI_PATHS.towerRecycleBtn)?.getComponent(Button) || null,
            find(UI_PATHS.towerRecycleCoinLabel)?.getComponent(Label) || null,
            find(UI_PATHS.towerRecycleLvLabel)?.getComponent(Label) || null,
            () => this.tryUpgradeTower(),
            () => this.tryRecycleTower(),
        );
        this.detailPanel.initialize();

        this.messageDialog = new MessageDialogView(
            find(UI_PATHS.messagePanel),
            find(UI_PATHS.messageLabel)?.getComponent(Label) || null,
            find(UI_PATHS.messageOkBtn)?.getComponent(Button) || null,
            find(UI_PATHS.messageCloseBtn)?.getComponent(Button) || null,
        );
        this.messageDialog.initialize();
    }

    /** 给 Node/Tower 下的每个基座挂上 BuildSpot 并注册。 */
    private setupBuildSpots(): void {
        const towerRoot = find(SCENE_PATHS.towerRoot);
        if (!towerRoot) {
            error('[TowerDefense] 找不到 Node/Tower 建塔节点。');
            return;
        }

        for (const child of towerRoot.children) {
            const spot = child.getComponent(BuildSpot) || child.addComponent(BuildSpot);
            spot.initialize(this);
            this.buildSpots.push(spot);
        }
    }

    private bindInput(): void {
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    }

    private unbindInput(): void {
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    }

    private resolvePath(): boolean {
        const pathNodes = PATH_NODE_NAMES.map((path) => find(path));
        if (pathNodes.some((node) => !node)) {
            error('[TowerDefense] 路径节点不完整，请检查 Door、point1-5 和 EndDoor。');
            return false;
        }
        this.path = pathNodes.map((node) => node!.worldPosition.clone());
        return true;
    }

    private createRuntimeRoots(): void {
        const gameplayRoot = find(SCENE_PATHS.gameplayRoot);

        this.enemyRoot = new Node('Enemies');
        this.enemyRoot.parent = gameplayRoot;

        this.projectileRoot = new Node('Projectiles');
        this.projectileRoot.parent = gameplayRoot;

        this.coinRoot = new Node('CoinDrops');
        this.coinRoot.parent = gameplayRoot;
        this.coinEffect = this.coinRoot.addComponent(CoinDropEffect);
        this.coinEffect.maxActiveCoins = COIN_DROP_CONFIG.maxActiveCoins;

        this.explosionRoot = new Node('Explosions');
        this.explosionRoot.parent = gameplayRoot;
        this.explosionEffect = this.explosionRoot.addComponent(ExplosionEffect);
    }

    private createWaveDirector(): void {
        this.waveDirector = new WaveDirector({
            onWaveStarted: () => {
                SoundLayer.instance.play('waveStart');
                this.updateUi();
            },
            onBatchRequested: (waveIndex, batchIndex) => this.spawnBatch(waveIndex, batchIndex),
            onAllWavesCompleted: () => {
                this.session.markCompleted();
                this.updateUi();
                log('[TowerDefense] 全部波次完成。');
            },
        });
    }

    // ===================== 资源加载 =====================

    /** 资源路径集中在 PrefabCatalog；这里只负责把加载结果交给各系统。 */
    private async loadGameAssets(): Promise<void> {
        try {
            await this.prefabs.loadAll();

            this.combat.configure(this.projectileRoot, this.prefabs.projectiles, this.prefabs.frostCharge);
            if (this.prefabs.coin) {
                this.coinEffect?.initialize(this.prefabs.coin);
            }
            if (this.prefabs.explosion) {
                this.explosionEffect?.initialize(this.prefabs.explosion);
            }
            if (this.prefabs.uiChooseItem) {
                this.choosePanel?.setPrefab(this.prefabs.uiChooseItem);
            }

            this.session.markReady();
            log('[TowerDefense] 怪物、塔、子弹、金币、血条、特效与 UI 资源加载完成。');
        } catch (loadError) {
            error(`[TowerDefense] 资源加载失败：${String(loadError)}`);
        }
    }

    // ===================== 主循环与刷怪 =====================

    protected update(deltaTime: number): void {
        if (!this.session.isReady || this.session.isEnded) {
            return;
        }
        this.waveDirector?.update(deltaTime, this.combat.activeEnemies.length);
    }

    private spawnBatch(waveIndex: number, batchIndex: number): void {
        const wave = WAVE_CONFIGS[waveIndex];
        const batch = wave.batches[batchIndex];
        if (!batch) {
            return;
        }

        const enemyConfig = ENEMY_CONFIGS[batch.enemyType];
        const maxHp = enemyConfig.hpOverride ?? Math.round(enemyConfig.maxHp * wave.hpMultiplier);

        for (let index = 0; index < batch.count; index += 1) {
            const column = index % FORMATION_COLUMNS;
            const row = Math.floor(index / FORMATION_COLUMNS);
            const laneOffset = (column - (FORMATION_COLUMNS - 1) * 0.5) * FORMATION_LANE_SPACING;
            const startDistance = -row * FORMATION_ROW_SPACING;

            this.spawnEnemyInstance(
                batch.enemyType,
                maxHp,
                laneOffset,
                startDistance,
                wave.hpMultiplier,
            );
        }
    }

    /** 统一生成一只怪物：波次奖励、Boss 缩放、血条与注册都在这里完成。 */
    private spawnEnemyInstance(
        enemyType: EnemyType,
        maxHp: number,
        laneOffset: number,
        startDistance: number,
        hpMultiplier: number,
        isBossSummon = false,
    ): void {
        const prefab = this.prefabs.enemies[enemyType];
        const config = ENEMY_CONFIGS[enemyType];
        if (!prefab || !this.enemyRoot) {
            return;
        }

        const enemyNode = instantiate(prefab);
        enemyNode.parent = this.enemyRoot;
        if (config.bossScale) {
            enemyNode.setScale(config.bossScale, config.bossScale, config.bossScale);
        }

        const enemy = enemyNode.getComponent(Enemy) || enemyNode.addComponent(Enemy);
        enemy.initialize(this, config, maxHp, this.path, laneOffset, startDistance, hpMultiplier);
        enemy.isBossSummon = isBossSummon;
        enemy.reward = getWaveReward(config.reward, hpMultiplier);

        if (this.gameCamera && this.prefabs.healthBar) {
            EnemyHealthBar.attach(enemy, this.gameCamera, this.prefabs.healthBar);
        }
        this.combat.registerEnemy(enemy);
    }

    // ===================== BattleContext =====================

    public findTarget(position: Vec3, range: number): Enemy | null {
        return this.combat.findTarget(position, range);
    }

    public getEnemiesInRadius(position: Vec3, radius: number): Enemy[] {
        return this.combat.getEnemiesInRadius(position, radius);
    }

    public getSeparationPush(self: Enemy, position: Vec3, radius: number, out: Vec3): Vec3 {
        return this.combat.getSeparationPush(self, position, radius, out);
    }

    public spawnProjectile(
        towerType: TowerType,
        config: TowerConfig,
        target: Enemy,
        effectPosition: Vec3,
        projectilePosition: Vec3,
    ): void {
        this.combat.spawnProjectile(towerType, config, target, effectPosition, projectilePosition);
    }

    public spawnExplosion(position: Vec3, _radius: number): void {
        this.explosionEffect?.play(position);
    }

    /** Boss 裂石召唤：在源怪物附近生成 Goblin，并限制同屏召唤物数量。 */
    public spawnReinforcement(
        source: Enemy,
        enemyType: EnemyType,
        hpMultiplier: number,
        count: number,
    ): void {
        if (!this.session.isReady || this.session.isEnded || !this.enemyRoot) {
            return;
        }

        const activeSummons = this.combat.activeEnemies.filter((enemy) => enemy.isBossSummon).length;
        const remaining = Math.max(0, BOSS_CONFIG.maxSummons - activeSummons);
        const spawnCount = Math.min(count, remaining);
        if (spawnCount <= 0) {
            return;
        }

        const config = ENEMY_CONFIGS[enemyType];
        const maxHp = Math.round(config.maxHp * Math.max(1, hpMultiplier));
        const startDistance = Math.max(0, source.distanceTravelled - FORMATION_ROW_SPACING);

        for (let index = 0; index < spawnCount; index += 1) {
            const side = index % 2 === 0 ? -1 : 1;
            const row = Math.floor(index / 2);
            const laneOffset = side * FORMATION_LANE_SPACING * (1 + row);
            this.spawnEnemyInstance(
                enemyType,
                maxHp,
                laneOffset,
                startDistance,
                hpMultiplier,
                true,
            );
        }
    }

    public onEnemyKilled(enemy: Enemy): void {
        this.combat.unregisterEnemy(enemy);
        this.economy.grant(enemy.reward);
        SoundLayer.instance.play('enemyKilled');
        this.updateUi();
        this.playCoinDrop(enemy);
    }

    public onEnemyEscaped(enemy: Enemy): void {
        this.combat.unregisterEnemy(enemy);
        SoundLayer.instance.play('enemyEscaped');
        const remainingHp = this.economy.applyCastleDamage(enemy.castleDamage);
        if (remainingHp <= 0) {
            this.session.markGameOver();
            this.closeBuildPanel();
            this.closeTowerDetailPanel();
            log('[TowerDefense] 城堡耐久为 0，游戏结束。');
        }
        this.updateUi();
    }

    /** 击杀后生成金币并飞向 HUD；HUD 坐标由 HudView 提供。 */
    private playCoinDrop(enemy: Enemy): void {
        if (!this.coinEffect || !this.prefabs.coin) {
            return;
        }

        const target = this.getCoinTarget();
        if (!target) {
            return;
        }

        const count = Math.min(
            COIN_DROP_CONFIG.maxCoins,
            Math.max(COIN_DROP_CONFIG.minCoins, Math.ceil(enemy.reward / COIN_DROP_CONFIG.rewardPerCoin)),
        );
        const start = enemy.node.worldPosition.clone();
        start.y += Math.max(0.3, enemy.aimHeight);
        this.coinEffect.play(start, target, count, COIN_DROP_CONFIG);
    }

    private getCoinTarget(): Vec3 | null {
        if (!this.gameCamera) {
            return null;
        }

        const coinPosition = this.hudView?.getCoinWorldPosition();
        const uiCamera = this.hudView?.getUiCamera();
        if (!coinPosition || !uiCamera) {
            return null;
        }

        const screen = uiCamera.worldToScreen(coinPosition, new Vec3());
        const ray = this.gameCamera.screenPointToRay(screen.x, screen.y);
        const distance = COIN_DROP_CONFIG.targetDistance;
        return new Vec3(
            ray.o.x + ray.d.x * distance,
            ray.o.y + ray.d.y * distance,
            ray.o.z + ray.d.z * distance,
        );
    }

    // ===================== 建塔交互 =====================

    private onTouchEnd(event: EventTouch): void {
        if (!this.session.isReady || this.session.isEnded) {
            return;
        }
        if (this.cameraController?.shouldBlockGameplayInput()) {
            return;
        }
        if (this.isAnyPanelActive()) {
            return;
        }

        const spot = this.pickBuildSpot(event.getLocation());
        if (!spot) {
            this.closeBuildPanel();
            return;
        }
        if (spot.isOccupied) {
            this.openTowerDetailPanel(spot);
            return;
        }

        this.selectedBuildSpot = spot;
        this.openBuildPanel();
    }

    private isAnyPanelActive(): boolean {
        return !!(this.choosePanel?.isOpen || this.detailPanel?.isOpen);
    }

    private pickBuildSpot(location: Vec2): BuildSpot | null {
        if (!this.gameCamera) {
            return null;
        }

        const ray = this.gameCamera.screenPointToRay(location.x, location.y);
        let nearest = Number.MAX_VALUE;
        let result: BuildSpot | null = null;

        for (const spot of this.buildSpots) {
            const distance = spot.getHitDistance(ray);
            if (distance < nearest) {
                nearest = distance;
                result = spot;
            }
        }
        return result;
    }

    private openBuildPanel(): void {
        this.choosePanel?.open(
            this.economy.coins,
            !!this.selectedBuildSpot && !this.selectedBuildSpot.isOccupied,
        );
    }

    private closeBuildPanel(): void {
        this.selectedBuildSpot = null;
        this.choosePanel?.close();
    }

    private refreshChooseItems(): void {
        this.choosePanel?.refresh(
            this.economy.coins,
            !!this.selectedBuildSpot && !this.selectedBuildSpot.isOccupied,
        );
    }

    /** 统一弹出信息提示；后续其它玩法提示都走这里。 */
    private showMessage(message: string): void {
        this.messageDialog?.show(message);
    }

    private tryBuildTower(towerType: TowerType): void {
        const spot = this.selectedBuildSpot;
        const prefab = this.prefabs.towers[towerType];
        const config = getTowerLevelConfig(towerType, 1);
        const rule = canBuildTower(towerType, spot?.isOccupied ?? true, this.economy.coins);

        if (!spot) {
            this.showMessage('请先选择一个建塔位置。');
            this.refreshChooseItems();
            return;
        }
        if (!rule.ok) {
            if (rule.reason === 'insufficient-coins') {
                this.showMessage(`金币不足，建造需要 ${config.cost} 金币。`);
            } else if (rule.reason === 'occupied') {
                this.showMessage('这个位置已经有塔了。');
            } else {
                this.showMessage('暂时无法建造这座塔。');
            }
            this.refreshChooseItems();
            return;
        }
        if (!prefab) {
            this.showMessage('塔模型加载失败，请稍后再试。');
            this.refreshChooseItems();
            return;
        }
        if (!this.economy.spend(config.cost)) {
            this.showMessage(`金币不足，建造需要 ${config.cost} 金币。`);
            this.refreshChooseItems();
            return;
        }

        const towerNode = instantiate(prefab);
        towerNode.parent = spot.node;
        towerNode.setPosition(0, 0, 0);
        const tower = towerNode.getComponent(Tower) || towerNode.addComponent(Tower);
        tower.initialize(this, towerType, config, 1);
        spot.towerNode = towerNode;
        spot.refreshRenderers();

        SoundLayer.instance.play('build');
        this.updateUi();
        this.closeBuildPanel();
    }

    // ===================== 塔详情：升级 / 回收 =====================

    private getSelectedTower(): { spot: BuildSpot; node: Node; tower: Tower } | null {
        const spot = this.selectedBuildSpot;
        const node = spot?.towerNode;
        const tower = node?.getComponent(Tower);
        if (!spot || !node || !tower) {
            return null;
        }
        return { spot, node, tower };
    }

    /** 上层把实体状态 + 规则结果组合成 View 可直接显示的纯数据。 */
    private buildTowerDetailData(): TowerDetailViewData | null {
        const selected = this.getSelectedTower();
        if (!selected) {
            return null;
        }

        const tower = selected.tower;
        const level = tower.currentLevel;
        const isMaxLevel = level >= TOWER_MAX_LEVEL;
        const currentConfig = getTowerLevelConfig(tower.kind, level);
        const nextConfig = isMaxLevel ? null : getTowerLevelConfig(tower.kind, level + 1);
        const upgradeCost = isMaxLevel ? 0 : getTowerUpgradeCost(tower.kind, level);
        const hasPrefab = !!this.prefabs.towerLevels[`${tower.kind}-${level + 1}`];

        return {
            towerName: TOWER_NAMES[tower.kind],
            level,
            maxLevel: TOWER_MAX_LEVEL,
            currentDamage: currentConfig.damage,
            nextDamage: nextConfig ? nextConfig.damage : null,
            currentRange: currentConfig.range,
            nextRange: nextConfig ? nextConfig.range : null,
            upgradeCost,
            canUpgrade: canUpgradeTower(tower.kind, level, this.economy.coins, hasPrefab).ok,
            refund: getTowerRefund(tower.kind, level),
        };
    }

    private openTowerDetailPanel(spot: BuildSpot): void {
        if (!spot.towerNode?.getComponent(Tower)) {
            return;
        }
        this.selectedBuildSpot = spot;
        const data = this.buildTowerDetailData();
        if (!data) {
            this.selectedBuildSpot = null;
            return;
        }
        this.detailPanel?.open(data);
    }

    private closeTowerDetailPanel(): void {
        this.selectedBuildSpot = null;
        this.detailPanel?.close();
    }

    private refreshTowerDetailPanel(): void {
        if (!this.detailPanel?.isOpen) {
            return;
        }
        const data = this.buildTowerDetailData();
        if (!data) {
            this.closeTowerDetailPanel();
            return;
        }
        this.detailPanel.refresh(data);
    }

    private tryUpgradeTower(): void {
        const selected = this.getSelectedTower();
        if (!selected) {
            return;
        }

        const { spot, node, tower } = selected;
        const level = tower.currentLevel;
        const prefab = this.prefabs.towerLevels[`${tower.kind}-${level + 1}`];
        const cost = getTowerUpgradeCost(tower.kind, level);
        const rule = canUpgradeTower(tower.kind, level, this.economy.coins, !!prefab);

        if (!rule.ok) {
            if (rule.reason === 'insufficient-coins') {
                this.showMessage(`金币不足，升级需要 ${cost} 金币。`);
            } else if (rule.reason === 'max-level') {
                this.showMessage(`${TOWER_NAMES[tower.kind]} 已经是满级了。`);
            } else if (rule.reason === 'missing-model') {
                error(`[TowerDefense] 找不到 ${tower.kind} Lv${level + 1} 的塔模型。`);
                this.showMessage('升级模型缺失，暂时无法升级。');
            } else {
                this.showMessage('暂时无法升级这座塔。');
            }
            this.refreshTowerDetailPanel();
            return;
        }
        if (!prefab) {
            this.showMessage('升级模型加载失败，请稍后再试。');
            this.refreshTowerDetailPanel();
            return;
        }
        if (!this.economy.spend(cost)) {
            this.showMessage(`金币不足，升级需要 ${cost} 金币。`);
            this.refreshTowerDetailPanel();
            return;
        }

        const yaw = node.eulerAngles.y;
        const upgradedNode = instantiate(prefab);
        upgradedNode.parent = spot.node;
        upgradedNode.setPosition(0, 0, 0);
        upgradedNode.setRotationFromEuler(0, yaw, 0);

        const upgradedTower = upgradedNode.getComponent(Tower) || upgradedNode.addComponent(Tower);
        upgradedTower.initialize(
            this,
            tower.kind,
            getTowerLevelConfig(tower.kind, level + 1),
            (level + 1) as TowerLevel,
        );

        spot.towerNode = upgradedNode;
        node.destroy();
        spot.refreshRenderers();

        SoundLayer.instance.play('upgrade');
        this.updateUi();
        log(`[TowerDefense] ${TOWER_NAMES[tower.kind]} 升级到 Lv${level + 1}。`);
    }

    private tryRecycleTower(): void {
        const selected = this.getSelectedTower();
        if (!selected || !canRecycleTower(true).ok) {
            this.showMessage('请先选择一座要回收的塔。');
            return;
        }

        const { spot, node, tower } = selected;
        const refund = this.economy.refundTower(tower.kind, tower.currentLevel);

        spot.towerNode = null;
        node.destroy();
        spot.refreshRenderers();
        this.closeTowerDetailPanel();

        SoundLayer.instance.play('recycle');
        this.updateUi();
        log(`[TowerDefense] 回收 ${TOWER_NAMES[tower.kind]}，返还 ${refund} 金币。`);
    }

    // ===================== HUD =====================

    /**
     * 用 director.tick 包装实现全局倍速：Cocos 3.8 的组件 update 直接使用
     * director.tick 传入的 dt，不走 Scheduler.setTimeScale，因此这里缩放源头 dt。
     */
    private installTimeScale(): void {
        if (this.originalTick) {
            return;
        }
        const original = director.tick;
        this.originalTick = original;
        director.tick = (dt: number): void => {
            original.call(director, dt * this.speedScale);
        };
    }

    private restoreTimeScale(): void {
        if (this.originalTick) {
            director.tick = this.originalTick;
            this.originalTick = null;
        }
        this.speedScale = 1;
    }

    /** 快进按钮：x1 -> x2 -> x3 -> x1。 */
    private cycleSpeed(): void {
        this.speedIndex = (this.speedIndex + 1) % SPEED_STEPS.length;
        this.speedScale = SPEED_STEPS[this.speedIndex];
        this.hudView?.setSpeed(this.speedScale);
        log(`[TowerDefense] 游戏速度 x${this.speedScale}。`);
    }

    private updateUi(): void {
        this.hudView?.setCoins(this.economy.coins);
        this.hudView?.setCastleHp(this.economy.castleHp);
        this.hudView?.setWave(
            this.session.isCompleted
                ? '完成'
                : String((this.waveDirector?.currentWaveIndex ?? 0) + 1),
        );
        this.refreshChooseItems();
        this.refreshTowerDetailPanel();
    }
}
