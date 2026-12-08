import {
    _decorator,
    Camera,
    Component,
    director,
    error,
    find,
    instantiate,
    log,
    Node,
    Vec3,
} from 'cc';
import { AssetLibrary } from '../core/AssetLibrary';
import type { BattleContext } from '../core/BattleContext';
import { Enemy } from '../Enemy';
import { EnemyHealthBar } from '../effects/EnemyHealthBar';
import { ExplosionEffect } from '../effects/ExplosionEffect';
import {
    ENEMY_CONFIGS,
    PATH_NODE_NAMES,
    getTowerLevelConfig,
} from '../GameConfig';
import type { EnemyType, TowerConfig, TowerLevel, TowerType } from '../GameConfig';
import { GameManager } from '../GameManager';
import { PrefabCatalog } from '../services/PrefabCatalog';
import { CombatSystem } from '../systems/CombatSystem';
import { Tower } from '../Tower';
import { SCENE_PATHS } from '../ui/UiPaths';

const { ccclass, executionOrder } = _decorator;

/** demo 场景动画测试用的怪物血量。 */
const DEMO_ENEMY_MAX_HP = 1_000_000;
/** demo 场景怪物移动速度，放慢便于观察所有塔的攻击动画。 */
const DEMO_ENEMY_SPEED = 0.15;
/** demo 场景中怪物挂点的路径。 */
const DEMO_ENEMY_ROOT_PATH = 'Node/Enemy';
/** demo 场景 12 个 Tower 节点依次对应的塔类型与等级。 */
const DEMO_TOWER_LEVELS: ReadonlyArray<readonly [TowerType, TowerLevel]> = [
    ['Archer', 1], ['Archer', 2], ['Archer', 3],
    ['Cannon', 1], ['Cannon', 2], ['Cannon', 3],
    ['Mage', 1], ['Mage', 2], ['Mage', 3],
    ['Frost', 1], ['Frost', 2], ['Frost', 3],
];

/**
 * demo 场景专用初始化器。
 *
 * 只在 demo.scene 中手动挂载；正式场景不引用此文件。
 * 它自带资源加载与战斗上下文，生成四塔三等级和一只高血量怪物用于动画测试。
 */
@ccclass('DemoSceneSetup')
@executionOrder(-1000)
export class DemoSceneSetup extends Component implements BattleContext {
    public readonly isGameOver = false;
    public readonly isCompleted = false;

    private readonly assets = new AssetLibrary();
    private readonly prefabs = new PrefabCatalog(this.assets);
    private readonly combat = new CombatSystem(this);
    private projectileRoot: Node | null = null;
    private explosionEffect: ExplosionEffect | null = null;
    private camera: Camera | null = null;
    private initializing = false;

    protected onLoad(): void {
        if (this.initializing) {
            return;
        }
        this.initializing = true;
        this.disableGameManagers();
        void this.initializeDemo();
    }

    protected onDestroy(): void {
        this.assets.releaseAll();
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

    public spawnReinforcement(
        _source: Enemy,
        _enemyType: EnemyType,
        _hpMultiplier: number,
        _count: number,
    ): void {
        // demo 只展示塔与高血量怪物，不推进 Boss 阶段。
    }

    public onEnemyKilled(_enemy: Enemy): void {
        // demo 不结算金币，也不推进关卡。
    }

    public onEnemyEscaped(enemy: Enemy): void {
        this.combat.unregisterEnemy(enemy);
        enemy.node.destroy();
    }

    // ===================== 初始化 =====================

    /** 避免正式 GameManager 在 demo 场景里跑路径校验和波次。 */
    private disableGameManagers(): void {
        const managers = director.getScene()?.getComponentsInChildren(GameManager) || [];
        for (const manager of managers) {
            manager.enabled = false;
        }
    }

    private async initializeDemo(): Promise<void> {
        try {
            await this.prefabs.loadAll();
            this.createRuntimeRoots();
            this.combat.configure(this.projectileRoot, this.prefabs.projectiles, this.prefabs.frostCharge);
            this.spawnTowers();
            this.spawnEnemy();
            log('[DemoSceneSetup] 12 座塔和 1 只高血量怪物已生成。');
        } catch (setupError) {
            error(`[DemoSceneSetup] demo 初始化失败：${String(setupError)}`);
        }
    }

    private createRuntimeRoots(): void {
        const gameplayRoot = find(SCENE_PATHS.gameplayRoot) || this.node;

        this.projectileRoot = new Node('DemoProjectiles');
        this.projectileRoot.parent = gameplayRoot;

        const explosionRoot = new Node('DemoExplosions');
        explosionRoot.parent = gameplayRoot;
        this.explosionEffect = explosionRoot.addComponent(ExplosionEffect);
        if (this.prefabs.explosion) {
            this.explosionEffect.initialize(this.prefabs.explosion);
        }

        this.camera = find(SCENE_PATHS.gameCamera)?.getComponent(Camera) || null;
    }

    private spawnTowers(): void {
        const towerRoot = find(SCENE_PATHS.towerRoot);
        if (!towerRoot) {
            error('[DemoSceneSetup] 找不到 Node/Tower。');
            return;
        }

        const towerNodes = towerRoot.children
            .filter((node) => /^Tower\d+$/.test(node.name))
            .sort((a, b) => Number(a.name.slice(5)) - Number(b.name.slice(5)));

        DEMO_TOWER_LEVELS.forEach(([towerType, level], index) => {
            const node = towerNodes[index];
            const prefab = this.prefabs.towerLevels[`${towerType}-${level}`];
            if (!node || !prefab) {
                error(`[DemoSceneSetup] 缺少 ${towerType} Lv${level} 的塔预制体或挂点节点。`);
                return;
            }

            for (const child of [...node.children]) {
                child.destroy();
            }

            const towerNode = instantiate(prefab);
            towerNode.parent = node;
            towerNode.setPosition(0, 0, 0);
            towerNode.setRotationFromEuler(0, 0, 0);
            const tower = towerNode.getComponent(Tower) || towerNode.addComponent(Tower);
            tower.initialize(this, towerType, getTowerLevelConfig(towerType, level), level);
        });
    }

    private spawnEnemy(): void {
        const enemyRoot = find(DEMO_ENEMY_ROOT_PATH);
        const enemyType: EnemyType = 'Golem';
        const prefab = this.prefabs.enemies[enemyType];
        if (!enemyRoot || !prefab) {
            error('[DemoSceneSetup] 找不到 Enemy 节点或 Golem 预制体。');
            return;
        }

        for (const child of [...enemyRoot.children]) {
            child.destroy();
        }

        const start = enemyRoot.worldPosition.clone();
        const roadPoints = PATH_NODE_NAMES.slice(1, -1)
            .map((path) => find(path)?.worldPosition.clone())
            .filter((point): point is Vec3 => !!point);
        const path = [start, ...roadPoints];
        if (path.length < 2) {
            path.push(start.clone().add(new Vec3(0, 0, 0.1)));
        }

        const enemyNode = instantiate(prefab);
        enemyNode.parent = enemyRoot;
        const enemy = enemyNode.getComponent(Enemy) || enemyNode.addComponent(Enemy);
        enemy.initialize(this, ENEMY_CONFIGS[enemyType], DEMO_ENEMY_MAX_HP, path, 0, 0);
        enemy.speed = DEMO_ENEMY_SPEED;
        this.combat.registerEnemy(enemy);

        if (this.camera && this.prefabs.healthBar) {
            EnemyHealthBar.attach(enemy, this.camera, this.prefabs.healthBar);
        }
    }
}
