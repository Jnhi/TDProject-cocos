import { instantiate, Node, Prefab, Vec3 } from 'cc';
import type { Enemy } from '../Enemy';
import { Projectile } from '../Projectile';
import type { TowerConfig, TowerType } from '../GameConfig';
import type { BattleContext } from '../core/BattleContext';

/**
 * 战斗系统（系统层）。
 *
 * 负责所有与“战斗查询”相关的职责：
 * - 维护存活怪物列表（注册 / 注销）；
 * - 塔的索敌（射程判断 + 优先攻击最靠近终点的目标）；
 * - 炸弹的范围目标查询；
 * - 生成子弹。
 *
 * 实体只通过 BattleContext 访问这些能力，不直接操作怪物数组。
 */
export class CombatSystem {
    private readonly enemies: Enemy[] = [];
    private projectileRoot: Node | null = null;
    private readonly projectilePrefabs: Partial<Record<TowerType, Prefab>> = {};

    public constructor(private readonly context: BattleContext) {}

    /** 当前存活怪物（只读视图，避免外部随意增删）。 */
    public get activeEnemies(): readonly Enemy[] {
        return this.enemies;
    }

    /** 注入运行时节点与子弹预制体（资源加载完成后调用）。 */
    public configure(projectileRoot: Node | null, prefabs: Partial<Record<TowerType, Prefab>>): void {
        this.projectileRoot = projectileRoot;
        Object.assign(this.projectilePrefabs, prefabs);
    }

    /** 怪物生成后注册到战斗系统。 */
    public registerEnemy(enemy: Enemy): void {
        this.enemies.push(enemy);
    }

    /** 怪物死亡或抵达终点后移除。 */
    public unregisterEnemy(enemy: Enemy): void {
        const index = this.enemies.indexOf(enemy);
        if (index >= 0) {
            this.enemies.splice(index, 1);
        }
    }

    /**
     * 在射程内寻找目标。
     * 规则：优先攻击“已行进距离最远”的怪物，避免漏怪。
     */
    public findTarget(position: Vec3, range: number): Enemy | null {
        let target: Enemy | null = null;
        const rangeSquared = range * range;
        for (const enemy of this.enemies) {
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

    /** 获取圆形范围内的存活怪物（炸弹范围伤害）。 */
    public getEnemiesInRadius(position: Vec3, radius: number): Enemy[] {
        const radiusSquared = radius * radius;
        return this.enemies.filter((enemy) => {
            if (!enemy.isAlive) {
                return false;
            }
            const enemyPosition = enemy.node.worldPosition;
            const deltaX = enemyPosition.x - position.x;
            const deltaZ = enemyPosition.z - position.z;
            return deltaX * deltaX + deltaZ * deltaZ <= radiusSquared;
        });
    }

    /** 生成一颗子弹，从塔口位置飞向目标。 */
    public spawnProjectile(
        towerType: TowerType,
        config: TowerConfig,
        target: Enemy,
        position: Vec3,
    ): void {
        const prefab = this.projectilePrefabs[towerType];
        if (!prefab || !this.projectileRoot) {
            return;
        }

        const projectileNode = instantiate(prefab);
        projectileNode.parent = this.projectileRoot;
        projectileNode.setWorldPosition(position);
        projectileNode.addComponent(Projectile).initialize(this.context, towerType, config, target);
    }
}
