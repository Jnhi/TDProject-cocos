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
import { Projectile } from './Projectile';
import { Tower } from './Tower';
import {
    ENEMY_CONFIGS,
    FIRST_WAVE_DELAY,
    FORMATION_COLUMNS,
    FORMATION_LANE_SPACING,
    FORMATION_ROW_SPACING,
    INITIAL_CASTLE_HP,
    INITIAL_COINS,
    NEXT_WAVE_DELAY,
    TOWER_CONFIGS,
    WAVE_CONFIGS,
} from './GameConfig';
import type { EnemyConfig, EnemyType, TowerConfig, TowerType } from './GameConfig';

const { ccclass, property } = _decorator;
const PATH_NODE_NAMES = [
    'Node/Door',
    'Node/Road/point1',
    'Node/Road/point2',
    'Node/Road/point3',
    'Node/Road/point4',
    'Node/Road/point5',
    'Node/EndDoor',
];

@ccclass('GameManager')
export class GameManager extends Component {
    public static instance: GameManager | null = null;

    @property(Label)
    private coinLabel: Label | null = null;

    @property(Label)
    private hpLabel: Label | null = null;

    @property(Label)
    private waveLabel: Label | null = null;

    @property(Camera)
    private gameCamera: Camera | null = null;

    private cameraController: CameraController | null = null;

    @property(Node)
    private chooseTowerPanel: Node | null = null;

    @property(Button)
    private archerButton: Button | null = null;

    @property(Button)
    private cannonButton: Button | null = null;

    public readonly activeEnemies: Enemy[] = [];
    public coins = INITIAL_COINS;
    public castleHp = INITIAL_CASTLE_HP;
    public isGameOver = false;
    public isCompleted = false;

    private readonly enemyPrefabs: Partial<Record<EnemyType, Prefab>> = {};
    private readonly towerPrefabs: Partial<Record<TowerType, Prefab>> = {};
    private readonly projectilePrefabs: Partial<Record<TowerType, Prefab>> = {};
    private readonly buildSpots: BuildSpot[] = [];
    private selectedBuildSpot: BuildSpot | null = null;
    private path: Vec3[] = [];
    private enemyRoot: Node | null = null;
    private projectileRoot: Node | null = null;
    private currentWaveIndex = 0;
    private currentBatchIndex = 0;
    private batchTimer = 0;
    private firstWaveCountdown = FIRST_WAVE_DELAY;
    private nextWaveCountdown = 0;
    private waveRunning = false;
    private ready = false;

    protected onLoad(): void {
        GameManager.instance = this;
        this.resolveUi();
        this.resolveBuildUi();
        this.setupBuildSpots();
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        this.archerButton?.node.on(Button.EventType.CLICK, this.onArcherClicked, this);
        this.cannonButton?.node.on(Button.EventType.CLICK, this.onCannonClicked, this);
        if (!this.resolvePath()) {
            return;
        }

        const gameplayRoot = find('Node');
        this.enemyRoot = new Node('Enemies');
        this.enemyRoot.parent = gameplayRoot;
        this.projectileRoot = new Node('Projectiles');
        this.projectileRoot.parent = gameplayRoot;
        this.updateUi();
        void this.loadGameAssets();
    }

    protected onDestroy(): void {
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        this.archerButton?.node.off(Button.EventType.CLICK, this.onArcherClicked, this);
        this.cannonButton?.node.off(Button.EventType.CLICK, this.onCannonClicked, this);
        if (GameManager.instance === this) {
            GameManager.instance = null;
        }
    }

    private resolveUi(): void {
        this.coinLabel = this.coinLabel || find('UICanvas/Layout/txtCoin')?.getComponent(Label) || null;
        this.hpLabel = this.hpLabel || find('UICanvas/Layout-001/txtHp')?.getComponent(Label) || null;
        this.waveLabel = this.waveLabel || find('UICanvas/Layout-002/txtWave')?.getComponent(Label) || null;
    }

    private resolveBuildUi(): void {
        this.gameCamera = this.gameCamera || find('Main Camera')?.getComponent(Camera) || null;
        this.cameraController = this.cameraController || this.gameCamera?.getComponent(CameraController) || null;
        this.chooseTowerPanel = this.chooseTowerPanel || find('UICanvas/UIChooseTower');
        this.archerButton = this.archerButton || find('UICanvas/UIChooseTower/BtnArcher')?.getComponent(Button) || null;
        this.cannonButton = this.cannonButton || find('UICanvas/UIChooseTower/BtnCannon')?.getComponent(Button) || null;
        if (this.chooseTowerPanel) {
            this.chooseTowerPanel.active = false;
        }
        const archerLabel = this.archerButton?.getComponentInChildren(Label);
        const cannonLabel = this.cannonButton?.getComponentInChildren(Label);
        if (archerLabel) {
            archerLabel.string = `Archer (${TOWER_CONFIGS.Archer.cost})`;
        }
        if (cannonLabel) {
            cannonLabel.string = `Cannon (${TOWER_CONFIGS.Cannon.cost})`;
        }
    }

    private setupBuildSpots(): void {
        const towerRoot = find('Node/Tower');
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

    private onTouchEnd(event: EventTouch): void {
        if (!this.ready || this.isGameOver || this.isCompleted) {
            return;
        }
        if (this.cameraController?.shouldBlockGameplayInput()) {
            return;
        }

        const location = event.getLocation();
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
        const tower = towerNode.addComponent(Tower);
        tower.initialize(this, towerType, config);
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

    private refreshBuildButtons(): void {
        const canBuild = !!this.selectedBuildSpot && !this.selectedBuildSpot.isOccupied;
        if (this.archerButton) {
            this.archerButton.interactable = canBuild && this.coins >= TOWER_CONFIGS.Archer.cost;
        }
        if (this.cannonButton) {
            this.cannonButton.interactable = canBuild && this.coins >= TOWER_CONFIGS.Cannon.cost;
        }
    }

    private resolvePath(): boolean {
        const pathNodes = PATH_NODE_NAMES.map((path) => find(path));
        if (pathNodes.some((node) => !node)) {
            error('[TowerDefense] 路径节点不完整，请检查 Door、point1-5 和 EndDoor。');
            return false;
        }
        this.path = pathNodes.map((node) => node.worldPosition.clone());
        return true;
    }

    private async loadGameAssets(): Promise<void> {
        try {
            const enemyEntries = (Object.keys(ENEMY_CONFIGS) as EnemyType[])
                .map((enemyType): [EnemyType, EnemyConfig] => [enemyType, ENEMY_CONFIGS[enemyType]]);
            const towerEntries = (Object.keys(TOWER_CONFIGS) as TowerType[])
                .map((towerType): [TowerType, TowerConfig] => [towerType, TOWER_CONFIGS[towerType]]);
            const [enemyPrefabs, towerPrefabs, projectilePrefabs] = await Promise.all([
                Promise.all(enemyEntries.map(([, config]) => this.loadPrefab(config.prefabPath))),
                Promise.all(towerEntries.map(([, config]) => this.loadPrefab(config.prefabPath))),
                Promise.all(towerEntries.map(([, config]) => this.loadPrefab(config.projectilePath))),
            ]);
            enemyEntries.forEach(([enemyType], index) => {
                this.enemyPrefabs[enemyType] = enemyPrefabs[index];
            });
            towerEntries.forEach(([towerType], index) => {
                this.towerPrefabs[towerType] = towerPrefabs[index];
                this.projectilePrefabs[towerType] = projectilePrefabs[index];
            });
            this.ready = true;
            log('[TowerDefense] 怪物、塔和子弹资源加载完成。');
        } catch (loadError) {
            error(`[TowerDefense] 资源加载失败：${String(loadError)}`);
        }
    }

    private loadPrefab(path: string): Promise<Prefab> {
        return new Promise((resolve, reject) => {
            resources.load(path, Prefab, (loadError, prefab) => {
                if (loadError || !prefab) {
                    reject(loadError || new Error(`找不到预制体 ${path}`));
                    return;
                }
                resolve(prefab);
            });
        });
    }

    protected update(deltaTime: number): void {
        if (!this.ready || this.isGameOver || this.isCompleted) {
            return;
        }

        if (this.firstWaveCountdown > 0) {
            this.firstWaveCountdown -= deltaTime;
            if (this.firstWaveCountdown <= 0) {
                this.startWave(0);
            }
            return;
        }

        if (this.nextWaveCountdown > 0) {
            this.nextWaveCountdown -= deltaTime;
            if (this.nextWaveCountdown <= 0) {
                this.startWave(this.currentWaveIndex + 1);
            }
            return;
        }

        if (!this.waveRunning) {
            return;
        }

        const wave = WAVE_CONFIGS[this.currentWaveIndex];
        if (this.currentBatchIndex < wave.batches.length) {
            this.batchTimer -= deltaTime;
            if (this.batchTimer <= 0) {
                this.spawnNextBatch();
            }
            return;
        }

        if (this.activeEnemies.length === 0) {
            this.waveRunning = false;
            if (this.currentWaveIndex >= WAVE_CONFIGS.length - 1) {
                this.isCompleted = true;
                this.updateUi();
                log('[TowerDefense] 全部波次完成。');
            } else {
                this.nextWaveCountdown = NEXT_WAVE_DELAY;
            }
        }
    }

    private startWave(waveIndex: number): void {
        this.currentWaveIndex = waveIndex;
        this.currentBatchIndex = 0;
        this.waveRunning = true;
        this.updateUi();
        this.spawnNextBatch();
    }

    private spawnNextBatch(): void {
        const wave = WAVE_CONFIGS[this.currentWaveIndex];
        const batch = wave.batches[this.currentBatchIndex];
        const prefab = this.enemyPrefabs[batch.enemyType];
        if (!prefab || !this.enemyRoot) {
            return;
        }

        for (let index = 0; index < batch.count; index += 1) {
            const column = index % FORMATION_COLUMNS;
            const row = Math.floor(index / FORMATION_COLUMNS);
            const laneOffset = (column - (FORMATION_COLUMNS - 1) * 0.5) * FORMATION_LANE_SPACING;
            const startDistance = -row * FORMATION_ROW_SPACING;
            const enemyNode = instantiate(prefab);
            enemyNode.parent = this.enemyRoot;
            const enemy = enemyNode.addComponent(Enemy);
            const maxHp = Math.round(ENEMY_CONFIGS[batch.enemyType].maxHp * wave.hpMultiplier);
            enemy.initialize(this, ENEMY_CONFIGS[batch.enemyType], maxHp, this.path, laneOffset, startDistance);
            this.activeEnemies.push(enemy);
        }

        this.currentBatchIndex += 1;
        this.batchTimer = wave.batchInterval;
    }

    public findTarget(position: Vec3, range: number): Enemy | null {
        let target: Enemy | null = null;
        const rangeSquared = range * range;
        for (const enemy of this.activeEnemies) {
            if (!enemy.isAlive) {
                continue;
            }
            const enemyPosition = enemy.node.worldPosition;
            const deltaX = enemyPosition.x - position.x;
            const deltaZ = enemyPosition.z - position.z;
            if (deltaX * deltaX + deltaZ * deltaZ > rangeSquared) {
                continue;
            }
            if (!target || enemy.distanceTravelled > target.distanceTravelled) {
                target = enemy;
            }
        }
        return target;
    }

    public getEnemiesInRadius(position: Vec3, radius: number): Enemy[] {
        const radiusSquared = radius * radius;
        return this.activeEnemies.filter((enemy) => {
            if (!enemy.isAlive) {
                return false;
            }
            const enemyPosition = enemy.node.worldPosition;
            const deltaX = enemyPosition.x - position.x;
            const deltaZ = enemyPosition.z - position.z;
            return deltaX * deltaX + deltaZ * deltaZ <= radiusSquared;
        });
    }

    public spawnProjectile(towerType: TowerType, config: TowerConfig, target: Enemy, position: Vec3): void {
        const prefab = this.projectilePrefabs[towerType];
        if (!prefab || !this.projectileRoot) {
            return;
        }
        const projectileNode = instantiate(prefab);
        projectileNode.parent = this.projectileRoot;
        projectileNode.setWorldPosition(position);
        const projectile = projectileNode.addComponent(Projectile);
        projectile.initialize(this, towerType, config, target);
    }

    public onEnemyKilled(enemy: Enemy): void {
        this.removeEnemy(enemy);
        this.coins += enemy.reward;
        this.updateUi();
    }

    public onEnemyEscaped(enemy: Enemy): void {
        this.removeEnemy(enemy);
        this.castleHp = Math.max(0, this.castleHp - enemy.castleDamage);
        if (this.castleHp <= 0) {
            this.isGameOver = true;
            this.closeBuildPanel();
            log('[TowerDefense] 城堡耐久为 0，游戏结束。');
        }
        this.updateUi();
    }

    private removeEnemy(enemy: Enemy): void {
        const index = this.activeEnemies.indexOf(enemy);
        if (index >= 0) {
            this.activeEnemies.splice(index, 1);
        }
    }

    private updateUi(): void {
        if (this.coinLabel) {
            this.coinLabel.string = String(this.coins);
        }
        if (this.hpLabel) {
            this.hpLabel.string = String(this.castleHp);
        }
        if (this.waveLabel) {
            this.waveLabel.string = this.isCompleted ? '完成' : String(this.currentWaveIndex + 1);
        }
        this.refreshBuildButtons();
    }
}
