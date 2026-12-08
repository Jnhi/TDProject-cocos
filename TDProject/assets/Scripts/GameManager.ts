import {
    _decorator,
    Button,
    Camera,
    Component,
    error,
    EventTouch,
    find,
    input,
    Input,
    instantiate,
    Label,
    log,
    Node,
    Prefab,
    resources,
    UITransform,
    Vec2,
    Vec3,
} from 'cc';
import { BuildSpot } from './BuildSpot';
import { CameraController } from './CameraController';
import { Enemy } from './Enemy';
import { Tower } from './Tower';
import {
    COIN_DROP_CONFIG,
    ENEMY_CONFIGS,
    EXPLOSION_CONFIG,
    ENEMY_HEALTH_BAR_CONFIG,
    FORMATION_COLUMNS,
    FORMATION_LANE_SPACING,
    FORMATION_ROW_SPACING,
    INITIAL_CASTLE_HP,
    INITIAL_COINS,
    PATH_NODE_NAMES,
    TOWER_CONFIGS,
    TOWER_MAX_LEVEL,
    TOWER_NAMES,
    WAVE_CONFIGS,
    getTowerLevelConfig,
    getTowerRefund,
    getTowerUpgradeCost,
} from './GameConfig';
import type { EnemyType, TowerConfig, TowerLevel, TowerType } from './GameConfig';
import { AssetLibrary } from './core/AssetLibrary';
import type { BattleContext } from './core/BattleContext';
import { CoinDropEffect } from './effects/CoinDropEffect';
import { EnemyHealthBar } from './effects/EnemyHealthBar';
import { ExplosionEffect } from './effects/ExplosionEffect';
import { CombatSystem } from './systems/CombatSystem';
import { WaveDirector } from './systems/WaveDirector';

const { ccclass, property } = _decorator;

/** 动态生成的建塔 item 缓存：按钮、各 Label 引用。 */
interface ChooseItem {
    towerType: TowerType;
    rootNode: Node;
    okButton: Button;
    nameLabel: Label;
    costLabel: Label;
    rangeLabel: Label;
    atkLabel: Label;
}

/** UI 节点路径（与场景严格对齐，编辑器改结构后同步更新）。 */
const UI_PATHS = {
    // 顶部 HUD
    uiCamera: 'UICanvas/Camera',
    coinLabel: 'UICanvas/TopPanel/Layout/txtCoin',
    hpLabel: 'UICanvas/TopPanel/Layout-001/txtHp',
    waveLabel: 'UICanvas/TopPanel/Layout-002/txtWave',
    // 选塔面板
    chooseTowerPanel: 'UICanvas/UIChooseTower',
    chooseLayout: 'UICanvas/UIChooseTower/ChooseLayout',
    chooseCloseBtn: 'UICanvas/UIChooseTower/btnClose',
    chooseTipLabel: 'UICanvas/UIChooseTower/txtTip',
    // 塔详情面板：场景里已有 UITowerDetail，直接使用实际节点路径
    towerDetailPanel: 'UICanvas/UITowerDetail',
    towerDetailCloseBtn: 'UICanvas/UITowerDetail/btnClose',
    towerDetailTipLabel: 'UICanvas/UITowerDetail/txtTip',
    towerUpgradeBtn: 'UICanvas/UITowerDetail/UpPanel/btnUpLv',
    towerUpgradeCostLabel: 'UICanvas/UITowerDetail/UpPanel/txtCost',
    towerUpgradeAtkLabel: 'UICanvas/UITowerDetail/UpPanel/txtAtk',
    towerUpgradeRangeLabel: 'UICanvas/UITowerDetail/UpPanel/txtRange',
    towerUpgradeLvLabel: 'UICanvas/UITowerDetail/UpPanel/txtLv',
    towerRecycleBtn: 'UICanvas/UITowerDetail/RecyclePanel/btnRecycle',
    towerRecycleCoinLabel: 'UICanvas/UITowerDetail/RecyclePanel/txtCoin',
    towerRecycleLvLabel: 'UICanvas/UITowerDetail/RecyclePanel/txtLv',
} as const;

/** 场景节点路径。 */
const SCENE_PATHS = {
    gameCamera: 'Main Camera',
    gameplayRoot: 'Node',
    towerRoot: 'Node/Tower',
} as const;

/**
 * 游戏总控（编排层）。
 *
 * 只负责把各模块组装起来，并把具体职责分给下层：
 * - AssetLibrary：预制体加载与缓存；
 * - WaveDirector：波次时间线；
 * - CombatSystem：存活怪物、索敌、子弹生成；
 * - Enemy / Tower / Projectile / BuildSpot：实体自身行为；
 * - CameraController：相机输入。
 *
 * 同时实现 BattleContext，作为实体访问战斗能力的统一入口。
 */
@ccclass('GameManager')
export class GameManager extends Component implements BattleContext {
    public static instance: GameManager | null = null;

    // ===================== 编辑器绑定（可留空，onLoad 自动查找） =====================
    @property(Label)
    private coinLabel: Label | null = null;

    @property(Label)
    private hpLabel: Label | null = null;

    @property(Label)
    private waveLabel: Label | null = null;

    @property(Camera)
    private gameCamera: Camera | null = null;

    // ===================== 选塔面板相关 =====================
    /** 选塔面板根节点。 */
    private chooseTowerPanel: Node | null = null;
    /** 选塔面板里的 item 容器（Layout 组件），UITowerChooseItem 实例挂这里。 */
    private chooseLayout: Node | null = null;
    /** 选塔面板的关闭按钮。 */
    private chooseCloseBtn: Button | null = null;
    /** 选塔面板顶部的提示文字。 */
    private chooseTipLabel: Label | null = null;
    /** UITowerChooseItem 预制体，面板展开时动态实例化。 */
    private uiChooseItemPrefab: Prefab | null = null;
    /** 当前面板里的建塔 item：类型 → {节点,按钮,Label 缓存}。 */
    private readonly chooseItems = new Map<TowerType, ChooseItem>();

    // ===================== 塔详情面板相关 =====================
    private towerDetailPanel: Node | null = null;
    private towerDetailCloseBtn: Button | null = null;
    private towerDetailTipLabel: Label | null = null;
    private towerUpgradeBtn: Button | null = null;
    private towerUpgradeCostLabel: Label | null = null;
    private towerUpgradeAtkLabel: Label | null = null;
    private towerUpgradeRangeLabel: Label | null = null;
    private towerUpgradeLvLabel: Label | null = null;
    private towerRecycleBtn: Button | null = null;
    private towerRecycleCoinLabel: Label | null = null;
    private towerRecycleLvLabel: Label | null = null;

    // ===================== 对外状态（供实体与 UI 读取） =====================
    public coins = INITIAL_COINS;
    public castleHp = INITIAL_CASTLE_HP;
    public isGameOver = false;
    public isCompleted = false;

    // ===================== 服务与系统 =====================
    private readonly assets = new AssetLibrary();
    private readonly combat = new CombatSystem(this);
    private waveDirector: WaveDirector | null = null;
    private cameraController: CameraController | null = null;

    // ===================== 运行时资源缓存 =====================
    private readonly enemyPrefabs: Partial<Record<EnemyType, Prefab>> = {};
    private readonly towerPrefabs: Partial<Record<TowerType, Prefab>> = {};
    /** 各塔各等级的预制体，键为 `${towerType}-${level}`。 */
    private readonly towerLevelPrefabs: Partial<Record<string, Prefab>> = {};
    private coinPrefab: Prefab | null = null;
    private healthBarPrefab: Prefab | null = null;
    private explosionPrefab: Prefab | null = null;

    // ===================== 场景与建塔状态 =====================
    private readonly buildSpots: BuildSpot[] = [];
    private selectedBuildSpot: BuildSpot | null = null;
    private path: Vec3[] = [];
    private enemyRoot: Node | null = null;
    private projectileRoot: Node | null = null;
    private coinRoot: Node | null = null;
    private coinEffect: CoinDropEffect | null = null;
    private explosionRoot: Node | null = null;
    private explosionEffect: ExplosionEffect | null = null;
    /** 预制体加载完成前不接收点击、不推进波次。 */
    private ready = false;

    protected onLoad(): void {
        GameManager.instance = this;

        // 1. 解析 UI 与场景引用。
        this.resolveHud();
        this.resolveBuildUi();
        this.setupBuildSpots();

        // 2. 绑定输入（路径异常时也保持解绑对称，见 onDestroy）。
        this.bindInput();

        // 3. 读取关卡路径，失败则停止初始化。
        if (!this.resolvePath()) {
            return;
        }

        // 4. 创建运行时容器与波次调度器。
        this.createRuntimeRoots();
        this.createWaveDirector();
        this.updateUi();

        // 5. 异步加载预制体，完成后才允许开始游戏。
        void this.loadGameAssets();
    }

    protected onDestroy(): void {
        this.unbindInput();
        if (GameManager.instance === this) {
            GameManager.instance = null;
        }
    }

    // ===================== 初始化 =====================

    /** 查找并缓存游戏 HUD 文本（顶栏金币/血量/波次）。 */
    private resolveHud(): void {
        this.coinLabel = this.coinLabel || find(UI_PATHS.coinLabel)?.getComponent(Label) || null;
        this.hpLabel = this.hpLabel || find(UI_PATHS.hpLabel)?.getComponent(Label) || null;
        this.waveLabel = this.waveLabel || find(UI_PATHS.waveLabel)?.getComponent(Label) || null;
    }

    /** 查找并初始化所有面板 UI、相机控制器，绑定面板关闭按钮。 */
    private resolveBuildUi(): void {
        this.gameCamera = this.gameCamera || find(SCENE_PATHS.gameCamera)?.getComponent(Camera) || null;
        this.cameraController = this.cameraController || this.gameCamera?.getComponent(CameraController) || null;

        // —— 选塔面板 ——
        this.chooseTowerPanel = this.chooseTowerPanel || find(UI_PATHS.chooseTowerPanel);
        this.chooseLayout = find(UI_PATHS.chooseLayout);
        this.chooseCloseBtn = find(UI_PATHS.chooseCloseBtn)?.getComponent(Button) || null;
        this.chooseTipLabel = find(UI_PATHS.chooseTipLabel)?.getComponent(Label) || null;
        this.chooseTowerPanel && (this.chooseTowerPanel.active = false);
        this.chooseCloseBtn?.node.on(Button.EventType.CLICK, this.closeBuildPanel, this);

        // —— 塔详情面板 ——
        this.towerDetailPanel = find(UI_PATHS.towerDetailPanel);
        this.towerDetailCloseBtn = find(UI_PATHS.towerDetailCloseBtn)?.getComponent(Button) || null;
        this.towerDetailTipLabel = find(UI_PATHS.towerDetailTipLabel)?.getComponent(Label) || null;
        this.towerUpgradeBtn = find(UI_PATHS.towerUpgradeBtn)?.getComponent(Button) || null;
        this.towerUpgradeCostLabel = find(UI_PATHS.towerUpgradeCostLabel)?.getComponent(Label) || null;
        this.towerUpgradeAtkLabel = find(UI_PATHS.towerUpgradeAtkLabel)?.getComponent(Label) || null;
        this.towerUpgradeRangeLabel = find(UI_PATHS.towerUpgradeRangeLabel)?.getComponent(Label) || null;
        this.towerUpgradeLvLabel = find(UI_PATHS.towerUpgradeLvLabel)?.getComponent(Label) || null;
        this.towerRecycleBtn = find(UI_PATHS.towerRecycleBtn)?.getComponent(Button) || null;
        this.towerRecycleCoinLabel = find(UI_PATHS.towerRecycleCoinLabel)?.getComponent(Label) || null;
        this.towerRecycleLvLabel = find(UI_PATHS.towerRecycleLvLabel)?.getComponent(Label) || null;
        this.towerDetailPanel && (this.towerDetailPanel.active = false);
        this.towerDetailCloseBtn?.node.on(Button.EventType.CLICK, this.closeTowerDetailPanel, this);
        this.towerUpgradeBtn?.node.on(Button.EventType.CLICK, this.tryUpgradeTower, this);
        this.towerRecycleBtn?.node.on(Button.EventType.CLICK, this.tryRecycleTower, this);

        // —— 加载 UITowerChooseItem 预制体 ——
        resources.load('UITowerChooseItem', Prefab, (err, prefab) => {
            if (err) {
                error(`[TowerDefense] 加载 UITowerChooseItem 失败：${err.message}`);
                return;
            }
            this.uiChooseItemPrefab = prefab;
        });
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

    /** 绑定全局触摸事件。建塔 item 的按钮在面板展开时动态绑定，关闭时解绑。 */
    private bindInput(): void {
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    }

    /** 与 bindInput 对称解绑，防止场景切换后残留回调。 */
    private unbindInput(): void {
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
    }

    /** 按配置顺序读取路径节点世界坐标。 */
    private resolvePath(): boolean {
        const pathNodes = PATH_NODE_NAMES.map((path) => find(path));
        if (pathNodes.some((node) => !node)) {
            error('[TowerDefense] 路径节点不完整，请检查 Door、point1-5 和 EndDoor。');
            return false;
        }
        this.path = pathNodes.map((node) => node!.worldPosition.clone());
        return true;
    }

    /** 创建怪物、子弹、金币与爆炸特效的运行时父节点，保持场景层级整洁。 */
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

    /** 创建波次调度器，把回调接到本类的刷怪与 UI 逻辑上。 */
    private createWaveDirector(): void {
        this.waveDirector = new WaveDirector({
            onWaveStarted: () => this.updateUi(),
            onBatchRequested: (waveIndex, batchIndex) => this.spawnBatch(waveIndex, batchIndex),
            onAllWavesCompleted: () => {
                this.isCompleted = true;
                this.updateUi();
                log('[TowerDefense] 全部波次完成。');
            },
        });
    }

    // ===================== 资源加载 =====================

    /** 并行加载全部怪物、塔、子弹、金币、血条和爆炸特效资源。 */
    private async loadGameAssets(): Promise<void> {
        try {
            const enemyEntries = (Object.keys(ENEMY_CONFIGS) as EnemyType[])
                .map((type) => [type, ENEMY_CONFIGS[type].prefabPath] as const);
            const towerTypes = Object.keys(TOWER_CONFIGS) as TowerType[];
            const towerEntries = towerTypes
                .map((type) => [type, TOWER_CONFIGS[type].prefabPath] as const);
            const projectileEntries = towerTypes
                .map((type) => [type, TOWER_CONFIGS[type].projectilePath] as const);
            const towerLevelEntries: Array<readonly [string, string]> = [];
            for (const type of towerTypes) {
                const config = TOWER_CONFIGS[type];
                const paths = [config.prefabPath];
                for (const step of config.upgrades) {
                    paths.push(step.prefabPath);
                }
                paths.forEach((path, index) => {
                    towerLevelEntries.push([`${type}-${index + 1}`, path]);
                });
            }

            const [enemyPrefabs, towerPrefabs, projectilePrefabs, towerLevelPrefabs, coinPrefab, healthBarPrefab, explosionPrefab] =
                await Promise.all([
                    this.assets.loadPrefabEntries(enemyEntries),
                    this.assets.loadPrefabEntries(towerEntries),
                    this.assets.loadPrefabEntries(projectileEntries),
                    this.assets.loadPrefabEntries(towerLevelEntries),
                    this.assets.loadPrefab(COIN_DROP_CONFIG.prefabPath),
                    this.assets.loadPrefab(ENEMY_HEALTH_BAR_CONFIG.prefabPath),
                    this.assets.loadPrefab(EXPLOSION_CONFIG.prefabPath),
                ]);

            Object.assign(this.enemyPrefabs, enemyPrefabs);
            Object.assign(this.towerPrefabs, towerPrefabs);
            Object.assign(this.towerLevelPrefabs, towerLevelPrefabs);
            this.combat.configure(this.projectileRoot, projectilePrefabs);
            this.coinPrefab = coinPrefab;
            this.coinEffect?.initialize(coinPrefab);
            this.healthBarPrefab = healthBarPrefab;
            this.explosionPrefab = explosionPrefab;
            this.explosionEffect?.initialize(explosionPrefab);

            this.ready = true;
            log('[TowerDefense] 怪物、塔、子弹、金币、血条和爆炸资源加载完成。');
        } catch (loadError) {
            error(`[TowerDefense] 资源加载失败：${String(loadError)}`);
        }
    }

    // ===================== 主循环 =====================

    protected update(deltaTime: number): void {
        if (!this.ready || this.isGameOver || this.isCompleted) {
            return;
        }
        this.waveDirector?.update(deltaTime, this.combat.activeEnemies.length);
    }

    /**
     * 生成一批怪物。
     * 同批怪物按四列多排排队，行走时用 laneOffset 保持队形。
     */
    private spawnBatch(waveIndex: number, batchIndex: number): void {
        const wave = WAVE_CONFIGS[waveIndex];
        const batch = wave.batches[batchIndex];
        const prefab = this.enemyPrefabs[batch.enemyType];
        if (!prefab || !this.enemyRoot) {
            return;
        }

        const enemyConfig = ENEMY_CONFIGS[batch.enemyType];
        const maxHp = Math.round(enemyConfig.maxHp * wave.hpMultiplier);

        for (let index = 0; index < batch.count; index += 1) {
            const column = index % FORMATION_COLUMNS;
            const row = Math.floor(index / FORMATION_COLUMNS);
            const laneOffset = (column - (FORMATION_COLUMNS - 1) * 0.5) * FORMATION_LANE_SPACING;
            // 负数距离表示在出生点后方排队，保证同时生成时不重叠。
            const startDistance = -row * FORMATION_ROW_SPACING;

            const enemyNode = instantiate(prefab);
            enemyNode.parent = this.enemyRoot;
            const enemy = enemyNode.getComponent(Enemy) || enemyNode.addComponent(Enemy);
            enemy.initialize(this, enemyConfig, maxHp, this.path, laneOffset, startDistance);
            if (this.gameCamera && this.healthBarPrefab) {
                EnemyHealthBar.attach(enemy, this.gameCamera, this.healthBarPrefab);
            }
            this.combat.registerEnemy(enemy);
        }
    }

    // ===================== 战斗上下文（BattleContext 实现） =====================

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
        position: Vec3,
    ): void {
        this.combat.spawnProjectile(towerType, config, target, position);
    }

    public spawnExplosion(position: Vec3, _radius: number): void {
        this.explosionEffect?.play(position);
    }

    public onEnemyKilled(enemy: Enemy): void {
        this.combat.unregisterEnemy(enemy);
        this.coins += enemy.reward;
        this.updateUi();
        this.playCoinDrop(enemy);
    }

    /** 击杀后在死亡点生成金币，并飞向 HUD 金币文本。 */
    private playCoinDrop(enemy: Enemy): void {
        if (!this.coinEffect || !this.coinPrefab) {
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

    /**
     * 把 UI 金币节点投影到主相机可渲染的世界坐标。
     * UI 与主相机共用同一屏幕尺寸，先用 UI 相机取屏幕点，再用主相机反投影。
     */
    private getCoinTarget(): Vec3 | null {
        if (!this.gameCamera || !this.coinLabel) {
            return null;
        }

        const uiCamera = find(UI_PATHS.uiCamera)?.getComponent(Camera);
        if (!uiCamera) {
            return null;
        }

        const screen = uiCamera.worldToScreen(this.coinLabel.node.worldPosition, new Vec3());
        const ray = this.gameCamera.screenPointToRay(screen.x, screen.y);
        const distance = COIN_DROP_CONFIG.targetDistance;
        return new Vec3(
            ray.o.x + ray.d.x * distance,
            ray.o.y + ray.d.y * distance,
            ray.o.z + ray.d.z * distance,
        );
    }

    public onEnemyEscaped(enemy: Enemy): void {
        this.combat.unregisterEnemy(enemy);
        this.castleHp = Math.max(0, this.castleHp - enemy.castleDamage);
        if (this.castleHp <= 0) {
            this.isGameOver = true;
            this.closeBuildPanel();
            this.closeTowerDetailPanel();
            log('[TowerDefense] 城堡耐久为 0，游戏结束。');
        }
        this.updateUi();
    }

    // ===================== 建塔交互 =====================

    private onTouchEnd(event: EventTouch): void {
        if (!this.ready || this.isGameOver || this.isCompleted) {
            return;
        }
        // 相机拖拽 / 捏合后不触发建塔，避免误操作。
        if (this.cameraController?.shouldBlockGameplayInput()) {
            return;
        }

        const location = event.getLocation();

        // 任何已展开的面板都优先拦截点击。
        if (this.isAnyPanelActive()) {
            return;
        }

        const spot = this.pickBuildSpot(location);
        if (!spot) {
            this.closeBuildPanel();
            return;
        }

        // 点到已建造的塔时打开详情面板，提供升级与回收。
        if (spot.isOccupied) {
            this.openTowerDetailPanel(spot);
            return;
        }

        this.selectedBuildSpot = spot;
        this.openBuildPanel();
    }

    /** 是否有任意面板处于展开状态，用来拦截点击避免误触。 */
    private isAnyPanelActive(): boolean {
        return !!(this.chooseTowerPanel?.active || this.towerDetailPanel?.active);
    }

    /** 用相机射线与所有基座包围盒求交，取最近的建塔基座。 */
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

    /** 打开选塔面板：动态生成 item、刷新按钮可点击状态。 */
    private openBuildPanel(): void {
        if (!this.chooseTowerPanel) {
            return;
        }
        this.spawnChooseItems();
        this.chooseTowerPanel.active = true;
        this.refreshChooseItems();
    }

    /** 关闭选塔面板：销毁动态 item、清空选中基座。 */
    private closeBuildPanel(): void {
        this.selectedBuildSpot = null;
        this.despawnChooseItems();
        if (this.chooseTowerPanel) {
            this.chooseTowerPanel.active = false;
        }
    }

    /**
     * 在选塔面板里动态生成每种塔的 UITowerChooseItem。
     * 实例挂到 ChooseLayout（Layout 组件）上，布局由 Layout 自动排列。
     * 面板展开时按需实例化，关闭时销毁。
     */
    private spawnChooseItems(): void {
        if (!this.uiChooseItemPrefab || !this.chooseLayout) {
            return;
        }

        this.despawnChooseItems();

        const towerTypes = Object.keys(TOWER_CONFIGS) as TowerType[];
        for (const towerType of towerTypes) {
            const config = TOWER_CONFIGS[towerType];
            const itemNode = instantiate(this.uiChooseItemPrefab);
            itemNode.parent = this.chooseLayout;

            const okButton = itemNode.getChildByName('btnOK')!.getComponent(Button)!;
            okButton.node.on(Button.EventType.CLICK, () => this.tryBuildTower(towerType), this);

            const chooseItem: ChooseItem = {
                towerType,
                rootNode: itemNode,
                okButton,
                nameLabel: itemNode.getChildByName('txtTowerName')!.getComponent(Label)!,
                costLabel: itemNode.getChildByName('txtCost')!.getComponent(Label)!,
                rangeLabel: itemNode.getChildByName('txtRange')!.getComponent(Label)!,
                atkLabel: itemNode.getChildByName('txtAtk')!.getComponent(Label)!,
            };
            chooseItem.nameLabel.string = TOWER_NAMES[towerType];
            chooseItem.costLabel.string = `费用 ${config.cost}`;
            chooseItem.rangeLabel.string = `射程 ${config.range}`;
            chooseItem.atkLabel.string = `攻击 ${config.damage}`;
            this.chooseItems.set(towerType, chooseItem);
        }
    }

    /** 销毁面板里所有动态生成的建塔 item。 */
    private despawnChooseItems(): void {
        for (const item of this.chooseItems.values()) {
            item.okButton.node.off(Button.EventType.CLICK);
            item.rootNode.destroy();
        }
        this.chooseItems.clear();
    }

    /** 尝试在选中的基座上建造指定类型的塔。 */
    private tryBuildTower(towerType: TowerType): void {
        const spot = this.selectedBuildSpot;
        const prefab = this.towerPrefabs[towerType];
        const config = getTowerLevelConfig(towerType, 1);

        if (!spot || spot.isOccupied || !prefab || this.coins < config.cost) {
            this.refreshChooseItems();
            return;
        }

        this.coins -= config.cost;

        const towerNode = instantiate(prefab);
        towerNode.parent = spot.node;
        towerNode.setPosition(0, 0, 0);
        const tower = towerNode.getComponent(Tower) || towerNode.addComponent(Tower);
        tower.initialize(this, towerType, config, 1);
        spot.towerNode = towerNode;
        spot.refreshRenderers();

        this.updateUi();
        this.closeBuildPanel();
    }

    /** 根据金币数量刷新所有建塔 item 的按钮可点击状态。 */
    private refreshChooseItems(): void {
        const canBuildSpot = !!this.selectedBuildSpot && !this.selectedBuildSpot.isOccupied;
        for (const item of this.chooseItems.values()) {
            item.okButton.interactable = canBuildSpot && this.coins >= TOWER_CONFIGS[item.towerType].cost;
        }
    }

    // ===================== 塔详情：升级 / 回收 =====================

    /** 当前选中的塔（必须同时有基座、节点与 Tower 组件）。 */
    private getSelectedTower(): { spot: BuildSpot; node: Node; tower: Tower } | null {
        const spot = this.selectedBuildSpot;
        const node = spot?.towerNode;
        const tower = node?.getComponent(Tower);
        if (!spot || !node || !tower) {
            return null;
        }
        return { spot, node, tower };
    }

    /** 点击已建造的塔：记录选中基座并显示详情面板。 */
    private openTowerDetailPanel(spot: BuildSpot): void {
        if (!this.towerDetailPanel || !spot.towerNode?.getComponent(Tower)) {
            return;
        }
        this.selectedBuildSpot = spot;
        this.towerDetailPanel.active = true;
        this.refreshTowerDetailPanel();
    }

    /** 关闭塔详情面板，并清空选中基座。 */
    private closeTowerDetailPanel(): void {
        this.selectedBuildSpot = null;
        if (this.towerDetailPanel) {
            this.towerDetailPanel.active = false;
        }
    }

    /** 按当前等级、金币和满级状态刷新详情面板文案与按钮状态。 */
    private refreshTowerDetailPanel(): void {
        if (!this.towerDetailPanel?.active) {
            return;
        }

        const selected = this.getSelectedTower();
        if (!selected) {
            this.closeTowerDetailPanel();
            return;
        }

        const tower = selected.tower;
        const towerName = TOWER_NAMES[tower.kind];
        const level = tower.currentLevel;
        const currentConfig = getTowerLevelConfig(tower.kind, level);
        const isMaxLevel = level >= TOWER_MAX_LEVEL;
        const nextConfig = isMaxLevel ? null : getTowerLevelConfig(tower.kind, level + 1);
        const upgradeCost = isMaxLevel ? 0 : getTowerUpgradeCost(tower.kind, level);

        if (this.towerDetailTipLabel) {
            this.towerDetailTipLabel.string = `${towerName}详情`;
        }
        if (this.towerUpgradeLvLabel) {
            this.towerUpgradeLvLabel.string = isMaxLevel
                ? `${towerName}：Lv${level}（满级）`
                : `${towerName}：Lv${level}->Lv${level + 1}`;
        }
        if (this.towerUpgradeCostLabel) {
            this.towerUpgradeCostLabel.string = isMaxLevel ? '已满级' : `花费 ${upgradeCost}`;
        }
        if (this.towerUpgradeAtkLabel) {
            this.towerUpgradeAtkLabel.string = isMaxLevel
                ? `攻击力 ${currentConfig.damage}`
                : `攻击力 ${currentConfig.damage}->${nextConfig!.damage}`;
        }
        if (this.towerUpgradeRangeLabel) {
            this.towerUpgradeRangeLabel.string = isMaxLevel
                ? `范围 ${currentConfig.range}`
                : `范围 ${currentConfig.range}->${nextConfig!.range}`;
        }
        if (this.towerUpgradeBtn) {
            this.towerUpgradeBtn.interactable = !isMaxLevel && this.coins >= upgradeCost;
        }

        if (this.towerRecycleLvLabel) {
            this.towerRecycleLvLabel.string = `${towerName}：Lv${level}`;
        }
        if (this.towerRecycleCoinLabel) {
            this.towerRecycleCoinLabel.string = `获得 ${getTowerRefund(tower.kind, level)}`;
        }
    }

    /** 升级选中塔：扣费、替换 L2/L3 模型与属性，保留当前朝向。 */
    private tryUpgradeTower(): void {
        const selected = this.getSelectedTower();
        if (!selected) {
            return;
        }

        const { spot, node, tower } = selected;
        const level = tower.currentLevel;
        if (level >= TOWER_MAX_LEVEL) {
            this.refreshTowerDetailPanel();
            return;
        }

        const cost = getTowerUpgradeCost(tower.kind, level);
        if (this.coins < cost) {
            this.refreshTowerDetailPanel();
            return;
        }

        const prefab = this.towerLevelPrefabs[`${tower.kind}-${level + 1}`];
        if (!prefab) {
            error(`[TowerDefense] 找不到 ${tower.kind} Lv${level + 1} 的塔模型。`);
            return;
        }

        this.coins -= cost;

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

        this.updateUi();
        this.refreshTowerDetailPanel();
        log(`[TowerDefense] ${TOWER_NAMES[tower.kind]} 升级到 Lv${level + 1}。`);
    }

    /** 回收选中塔：按累计投入返还金币，释放基座以便重新建造。 */
    private tryRecycleTower(): void {
        const selected = this.getSelectedTower();
        if (!selected) {
            return;
        }

        const { spot, node, tower } = selected;
        const refund = getTowerRefund(tower.kind, tower.currentLevel);
        this.coins += refund;

        spot.towerNode = null;
        node.destroy();
        spot.refreshRenderers();
        this.closeTowerDetailPanel();
        this.updateUi();
        log(`[TowerDefense] 回收 ${TOWER_NAMES[tower.kind]}，返还 ${refund} 金币。`);
    }

    // ===================== HUD =====================

    /** 刷新所有 HUD 文本 + 各面板内按钮状态。 */
    private updateUi(): void {
        if (this.coinLabel) {
            this.coinLabel.string = String(this.coins);
        }
        if (this.hpLabel) {
            this.hpLabel.string = String(this.castleHp);
        }
        if (this.waveLabel) {
            this.waveLabel.string = this.isCompleted
                ? '完成'
                : String((this.waveDirector?.currentWaveIndex ?? 0) + 1);
        }
        this.refreshChooseItems();
        this.refreshTowerDetailPanel();
    }
}
