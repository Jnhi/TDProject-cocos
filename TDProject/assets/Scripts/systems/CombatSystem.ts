import { instantiate, Node, Prefab, Vec3 } from 'cc';
import type { Enemy } from '../Enemy';
import { Projectile } from '../Projectile';
import { FrostChargeEffect } from '../effects/FrostChargeEffect';
import { SoundLayer } from './SoundLayer';
import { ENEMY_MOTION_CONFIG } from '../GameConfig';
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
    private chargePrefab: Prefab | null = null;

    public constructor(private readonly context: BattleContext) {}

    /** 当前存活怪物（只读视图，避免外部随意增删）。 */
    public get activeEnemies(): readonly Enemy[] {
        return this.enemies;
    }

    /** 注入运行时节点、子弹预制体与聚气粒子预制体（资源加载完成后调用）。 */
    public configure(
        projectileRoot: Node | null,
        prefabs: Partial<Record<TowerType, Prefab>>,
        chargePrefab: Prefab | null = null,
    ): void {
        this.projectileRoot = projectileRoot;
        Object.assign(this.projectilePrefabs, prefabs);
        this.chargePrefab = chargePrefab;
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

    /**
     * 群体避让查询：汇总 radius 内其他存活怪物对 self 的推挤。
     * 推力随距离衰减（越近推得越狠），返回世界坐标 XZ 向量。
     * 怪物侧只取横向分量使用，纵向行进节奏不受影响。
     */
    public getSeparationPush(self: Enemy, position: Vec3, radius: number, out: Vec3): Vec3 {
        out.set(0, 0, 0);
        const radiusSquared = radius * radius;

        for (const enemy of this.enemies) {
            if (enemy === self || !enemy.isAlive) {
                continue;
            }
            const other = enemy.node.worldPosition;
            const deltaX = other.x - position.x;
            const deltaZ = other.z - position.z;
            const distanceSquared = deltaX * deltaX + deltaZ * deltaZ;
            if (distanceSquared <= 0.000001 || distanceSquared >= radiusSquared) {
                continue;
            }

            const distance = Math.sqrt(distanceSquared);
            // 除以距离 = 归一化方向；乘 (1 - d/r) = 距离衰减权重。
            const weight = (1 - distance / radius) / distance * ENEMY_MOTION_CONFIG.separationStrength;
            out.x += deltaX * weight;
            out.z += deltaZ * weight;
        }
        return out;
    }

    /** 生成子弹；配置了 chargeDuration 的塔会先播聚气，再发射。 */
    public spawnProjectile(
        towerType: TowerType,
        config: TowerConfig,
        target: Enemy,
        effectPosition: Vec3,
        projectilePosition: Vec3,
    ): void {
        const prefab = this.projectilePrefabs[towerType];
        if (!prefab || !this.projectileRoot) {
            return;
        }

        if (config.chargeDuration > 0) {
            this.spawnCharge(towerType, prefab, config, target, effectPosition, projectilePosition);
            return;
        }

        this.spawnProjectileNow(towerType, prefab, config, target, projectilePosition);
    }

    /** 在 EffectNode 播放聚气粒子，并在 ShootNode 预生成炸弹，聚气结束后交回发射逻辑。 */
    private spawnCharge(
        towerType: TowerType,
        prefab: Prefab,
        config: TowerConfig,
        target: Enemy,
        effectPosition: Vec3,
        projectilePosition: Vec3,
    ): void {
        if (!this.projectileRoot) {
            return;
        }

        // Tower 复用挂点位置，延迟发射前必须复制一份。
        const chargePosition = effectPosition.clone();
        const bombPosition = projectilePosition.clone();
        const chargeNode = new Node('FrostCharge');
        chargeNode.parent = this.projectileRoot;
        chargeNode.setWorldPosition(chargePosition);

        const effect = chargeNode.addComponent(FrostChargeEffect);
        SoundLayer.instance.play('frostCharge');
        effect.initialize(
            this.chargePrefab,
            prefab,
            bombPosition,
            config.chargeDuration,
            (bombNode) => {
                if (!bombNode) {
                    if (target.isAlive) {
                        this.spawnProjectileNow(towerType, prefab, config, target, bombPosition);
                    }
                    return;
                }

                if (target.isAlive) {
                    bombNode.addComponent(Projectile).initialize(this.context, towerType, config, target);
                } else {
                    bombNode.destroy();
                }
            },
        );
    }

    /** 立即生成一颗真实子弹。 */
    private spawnProjectileNow(
        towerType: TowerType,
        prefab: Prefab,
        config: TowerConfig,
        target: Enemy,
        position: Vec3,
    ): void {
        if (!this.projectileRoot) {
            return;
        }

        const projectileNode = instantiate(prefab);
        projectileNode.parent = this.projectileRoot;
        projectileNode.setWorldPosition(position);
        projectileNode.addComponent(Projectile).initialize(this.context, towerType, config, target);
    }
}
