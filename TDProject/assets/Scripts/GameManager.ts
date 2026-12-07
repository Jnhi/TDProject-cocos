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
    UITransform,
    Vec2,
    Vec3,
} from 'cc';
import { BuildSpot } from './BuildSpot';
import { CameraController } from './CameraController';
import { Enemy } from './Enemy';
import { Tower } from './Tower';
import {
    ENEMY_CONFIGS,
    FORMATION_COLUMNS,
    FORMATION_LANE_SPACING,
    FORMATION_ROW_SPACING,
    INITIAL_CASTLE_HP,
    INITIAL_COINS,
    PATH_NODE_NAMES,
    TOWER_CONFIGS,
    WAVE_CONFIGS,
} from './GameConfig';
import type { EnemyType, TowerConfig, TowerType } from './GameConfig';
import { AssetLibrary } from './core/AssetLibrary';
import type { BattleContext } from './core/BattleContext';
import { CombatSystem } from './systems/CombatSystem';
import { WaveDirector } from './systems/WaveDirector';

const { ccclass, property } = _decorator;

/** UI 节点路径：编辑器属性未绑定时的兜底查找路径。 */
const UI_PATHS = {
    coinLabel: 'UICanvas/Layout/txtCoin',
    hpLabel: 'UICanvas/Layout-001/txtHp',
    waveLabel: 'UICanvas/Layout-002/txtWave',
    chooseTowerPanel: 'UICanvas/UIChooseTower',
    archerButton: 'UICanvas/UIChooseTower/BtnArcher',
    cannonButton: 'UICanvas/UIChooseTower/BtnCannon',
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

    @property(Node)
    private chooseTowerPanel: Node | null = null;

    @property(Button)
    private archerButton: Button | null = null;

    @property(Button)
    private cannonButton: Button | null = null;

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

    // ===================== 场景与建塔状态 =====================
    private readonly buildSpots: BuildSpot[] = [];
    private selectedBuildSpot: BuildSpot | null = null;
    private path: Vec3[] = [];
    private enemyRoot: Node | null = null;
    private projectileRoot: Node | null = null;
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

    /** 查找并缓存游戏 HUD 文本。 */
    private resolveHud(): void {
        this.coinLabel = this.coinLabel || find(UI_PATHS.coinLabel)?.getComponent(Label) || null;
        this.hpLabel = this.hpLabel || find(UI_PATHS.hpLabel)?.getComponent(Label) || null;
        this.waveLabel = this.waveLabel || find(UI_PATHS.waveLabel)?.getComponent(Label) || null;
    }

    /** 查找并初始化建塔相关 UI、相机控制器。 */
    private resolveBuildUi(): void {
        this.gameCamera = this.gameCamera || find(SCENE_PATHS.gameCamera)?.getComponent(Camera) || null;
        this.cameraController = this.cameraController || this.gameCamera?.getComponent(CameraController) || null;
        this.chooseTowerPanel = this.chooseTowerPanel || find(UI_PATHS.chooseTowerPanel);
        this.archerButton = this.archerButton || find(UI_PATHS.archerButton)?.getComponent(Button) || null;
        this.cannonButton = this.cannonButton || find(UI_PATHS.cannonButton)?.getComponent(Button) || null;

        if (this.chooseTowerPanel) {
            this.chooseTowerPanel.active = false;
        }

        // 按钮文本直接读取配置，改价格时无需再手动改 UI。
        const archerLabel = this.archerButton?.getComponentInChildren(Label);
        const cannonLabel = this.cannonButton?.getComponentInChildren(Label);
        if (archerLabel) {
            archerLabel.string = `Archer (${TOWER_CONFIGS.Archer.cost})`;
        }
        if (cannonLabel) {
            cannonLabel.string = `Cannon (${TOWER_CONFIGS.Cannon.cost})`;
        }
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

    /** 绑定全局触摸与建塔按钮事件。 */
    private bindInput(): void {
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        this.archerButton?.node.on(Button.EventType.CLICK, this.onArcherClicked, this);
        this.cannonButton?.node.on(Button.EventType.CLICK, this.onCannonClicked, this);
    }

    /** 与 bindInput 对称解绑，防止场景切换后残留回调。 */
    private unbindInput(): void {
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        this.archerButton?.node.off(Button.EventType.CLICK, this.onArcherClicked, this);
        this.cannonButton?.node.off(Button.EventType.CLICK, this.onCannonClicked, this);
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

    /** 创建怪物与子弹的运行时父节点，保持场景层级整洁。 */
    private createRuntimeRoots(): void {
        const gameplayRoot = find(SCENE_PATHS.gameplayRoot);

        this.enemyRoot = new Node('Enemies');
        this.enemyRoot.parent = gameplayRoot;

        this.projectileRoot = new Node('Projectiles');
        this.projectileRoot.parent = gameplayRoot;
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

    /** 并行加载全部怪物、塔和子弹预制体。 */
    private async loadGameAssets(): Promise<void> {
        try {
            const enemyEntries = (Object.keys(ENEMY_CONFIGS) as EnemyType[])
                .map((type) => [type, ENEMY_CONFIGS[type].prefabPath] as const);
            const towerEntries = (Object.keys(TOWER_CONFIGS) as TowerType[])
                .map((type) => [type, TOWER_CONFIGS[type].prefabPath] as const);
            const projectileEntries = towerEntries
                .map(([type]) => [type, TOWER_CONFIGS[type].projectilePath] as const);

            const [enemyPrefabs, towerPrefabs, projectilePrefabs] = await Promise.all([
                this.assets.loadPrefabEntries(enemyEntries),
                this.assets.loadPrefabEntries(towerEntries),
                this.assets.loadPrefabEntries(projectileEntries),
            ]);

            Object.assign(this.enemyPrefabs, enemyPrefabs);
            Object.assign(this.towerPrefabs, towerPrefabs);
            this.combat.configure(this.projectileRoot, projectilePrefabs);

            this.ready = true;
            log('[TowerDefense] 怪物、塔和子弹资源加载完成。');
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
            const enemy = enemyNode.addComponent(Enemy);
            enemy.initialize(this, enemyConfig, maxHp, this.path, laneOffset, startDistance);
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

    public onEnemyKilled(enemy: Enemy): void {
        this.combat.unregisterEnemy(enemy);
        this.coins += enemy.reward;
        this.updateUi();
    }

    public onEnemyEscaped(enemy: Enemy): void {
        this.combat.unregisterEnemy(enemy);
        this.castleHp = Math.max(0, this.castleHp - enemy.castleDamage);
        if (this.castleHp <= 0) {
            this.isGameOver = true;
            this.closeBuildPanel();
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

        // 点击落在已展开的选塔面板上时，交给按钮自己处理。
        if (this.chooseTowerPanel?.active) {
            const hitUi = this.chooseTowerPanel.getComponentsInChildren(UITransform)
                .some((transform) => transform.hitTest(location));
            if (hitUi) {
                return;
            }
        }

        const spot = this.pickBuildSpot(location);
        if (!spot) {
            this.closeBuildPanel();
            return;
        }

        this.selectedBuildSpot = spot;
        if (this.chooseTowerPanel) {
            this.chooseTowerPanel.active = true;
        }
        this.refreshBuildButtons();
    }

    /** 用相机射线与所有基座包围盒求交，取最近的可建塔位。 */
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

    private onArcherClicked(): void {
        this.tryBuildTower('Archer');
    }

    private onCannonClicked(): void {
        this.tryBuildTower('Cannon');
    }

    private tryBuildTower(towerType: TowerType): void {
        const spot = this.selectedBuildSpot;
        const prefab = this.towerPrefabs[towerType];
        const config = TOWER_CONFIGS[towerType];

        if (!spot || spot.isOccupied || !prefab || this.coins < config.cost) {
            this.refreshBuildButtons();
            return;
        }

        this.coins -= config.cost;

        const towerNode = instantiate(prefab);
        towerNode.parent = spot.node;
        towerNode.setPosition(0, 0, 0);
        towerNode.addComponent(Tower).initialize(this, towerType, config);
        spot.towerNode = towerNode;

        this.updateUi();
        this.closeBuildPanel();
    }

    private closeBuildPanel(): void {
        this.selectedBuildSpot = null;
        if (this.chooseTowerPanel) {
            this.chooseTowerPanel.active = false;
        }
        this.refreshBuildButtons();
    }

    /** 根据是否选中空位和金币数量刷新按钮可点击状态。 */
    private refreshBuildButtons(): void {
        const canBuild = !!this.selectedBuildSpot && !this.selectedBuildSpot.isOccupied;
        if (this.archerButton) {
            this.archerButton.interactable = canBuild && this.coins >= TOWER_CONFIGS.Archer.cost;
        }
        if (this.cannonButton) {
            this.cannonButton.interactable = canBuild && this.coins >= TOWER_CONFIGS.Cannon.cost;
        }
    }

    // ===================== HUD =====================

    private updateUi(): void {
        if (this.coinLabel) {
            this.coinLabel.string = String(this.coins);
        }
        if (this.hpLabel) {
            this.hpLabel.string = String(this.castleHp);
        }
        if (this.waveLabel) {
            // 未开始时显示第 1 波，通关后显示“完成”。
            this.waveLabel.string = this.isCompleted
                ? '完成'
                : String((this.waveDirector?.currentWaveIndex ?? 0) + 1);
        }
        this.refreshBuildButtons();
    }
}
