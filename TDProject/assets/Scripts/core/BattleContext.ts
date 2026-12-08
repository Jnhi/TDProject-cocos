import type { Vec3 } from 'cc';
import type { Enemy } from '../Enemy';
import type { EnemyType, TowerConfig, TowerType } from '../GameConfig';

/**
 * 战斗上下文（契约层）。
 *
 * 怪物、塔、子弹只依赖这个接口，而不直接依赖 GameManager。
 * 好处：
 * - 实体逻辑可以被其他关卡/模式复用，只要提供同样能力的上下文；
 * - 避免实体与 GameManager 之间形成循环依赖；
 * - GameManager 负责组合各系统，并实现该接口即可。
 */
export interface BattleContext {
    /** 游戏是否失败。 */
    readonly isGameOver: boolean;
    /** 关卡是否已通关。 */
    readonly isCompleted: boolean;

    /** 在指定位置和射程内寻找优先攻击目标。 */
    findTarget(position: Vec3, range: number): Enemy | null;

    /** 获取圆形范围内的存活怪物（范围伤害用）。 */
    getEnemiesInRadius(position: Vec3, radius: number): Enemy[];

    /**
     * 计算群体避让推力：把周围怪物对 self 的推挤汇总成世界坐标 XZ 向量。
     * out 参数由调用方传入以避免每帧分配。
     */
    getSeparationPush(self: Enemy, position: Vec3, radius: number, out: Vec3): Vec3;

    /** 从塔挂点发射子弹：effectPosition 用于播放聚气特效，projectilePosition 用于生成子弹。 */
    spawnProjectile(
        towerType: TowerType,
        config: TowerConfig,
        target: Enemy,
        effectPosition: Vec3,
        projectilePosition: Vec3,
    ): void;

    /** 在指定位置播放炸弹爆炸特效。 */
    spawnExplosion(position: Vec3, radius: number): void;

    /** Boss 裂石召唤：在源怪物附近补充指定类型的怪物。 */
    spawnReinforcement(
        source: Enemy,
        enemyType: EnemyType,
        hpMultiplier: number,
        count: number,
    ): void;

    /** 怪物被击杀：结算金币。 */
    onEnemyKilled(enemy: Enemy): void;

    /** 怪物抵达终点：结算城堡耐久。 */
    onEnemyEscaped(enemy: Enemy): void;
}
