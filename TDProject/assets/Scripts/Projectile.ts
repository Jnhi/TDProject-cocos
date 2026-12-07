import { _decorator, Component, Vec3 } from 'cc';
import type { BattleContext } from './core/BattleContext';
import type { Enemy } from './Enemy';
import type { TowerConfig, TowerType } from './GameConfig';

const { ccclass } = _decorator;

/** 子弹最长存活时间，超过后自动销毁，避免目标异常时残留。 */
const MAX_LIFETIME = 5;
/** 炸弹飞行时额外抬起的抛物线高度。 */
const BOMB_ARC_HEIGHT = 1.6;
/** 最短飞行时长，防止距离过近时进度瞬间到 1。 */
const MIN_FLIGHT_DURATION = 0.2;
/** 箭矢判定命中的最小距离。 */
const MIN_HIT_DISTANCE = 0.2;

/**
 * 子弹实体。
 *
 * 两种塔共用同一套生命周期，但在 update 中按塔类型分流：
 * - 弓箭（Archer）：直线追踪目标，接触后造成单体伤害；
 * - 加农炮（Cannon）：抛物线飞行，落点造成范围伤害。
 */
@ccclass('Projectile')
export class Projectile extends Component {
    private context: BattleContext | null = null;
    private target: Enemy | null = null;
    private towerType: TowerType = 'Archer';
    private config: TowerConfig | null = null;

    private elapsed = 0;
    /** 炸弹从起点飞到落点的总时长。 */
    private flightDuration = 0;
    private initialized = false;

    private readonly startPosition = new Vec3();
    private readonly targetPosition = new Vec3();
    private readonly nextPosition = new Vec3();
    private readonly direction = new Vec3();

    /** 初始化子弹：记录起点和目标，并预计算炸弹飞行时长。 */
    public initialize(
        context: BattleContext,
        towerType: TowerType,
        config: TowerConfig,
        target: Enemy,
    ): void {
        this.context = context;
        this.towerType = towerType;
        this.config = config;
        this.target = target;

        this.startPosition.set(this.node.worldPosition);
        this.target.getAimPosition(this.targetPosition);
        this.flightDuration = Math.max(
            MIN_FLIGHT_DURATION,
            Vec3.distance(this.startPosition, this.targetPosition) / config.projectileSpeed,
        );
        this.initialized = true;
    }

    protected update(deltaTime: number): void {
        if (!this.initialized || !this.context || !this.config) {
            return;
        }
        if (this.context.isGameOver || this.context.isCompleted) {
            return;
        }

        this.elapsed += deltaTime;
        if (this.elapsed > MAX_LIFETIME) {
            this.node.destroy();
            return;
        }

        // 目标仍存活时持续刷新瞄点，移动中的目标也能被追踪。
        if (this.target?.isAlive) {
            this.target.getAimPosition(this.targetPosition);
        }

        if (this.towerType === 'Archer') {
            this.updateArrow(deltaTime);
        } else {
            this.updateBomb();
        }
    }

    /** 箭矢：直线飞向目标，命中后造成单体伤害。 */
    private updateArrow(deltaTime: number): void {
        if (!this.target?.isAlive || !this.config) {
            this.node.destroy();
            return;
        }

        Vec3.subtract(this.direction, this.targetPosition, this.node.worldPosition);
        const distance = this.direction.length();
        const movement = this.config.projectileSpeed * deltaTime;

        // 本帧移动距离已覆盖目标，直接判定命中。
        if (distance <= Math.max(MIN_HIT_DISTANCE, movement)) {
            this.target.takeDamage(this.config.damage);
            this.node.destroy();
            return;
        }

        this.direction.normalize();
        this.nextPosition.set(this.node.worldPosition);
        this.nextPosition.x += this.direction.x * movement;
        this.nextPosition.y += this.direction.y * movement;
        this.nextPosition.z += this.direction.z * movement;

        this.node.setWorldPosition(this.nextPosition);
        this.node.forward = this.direction;
    }

    /** 炸弹：按固定时长做抛物线插值，落地后造成范围伤害。 */
    private updateBomb(): void {
        if (!this.config) {
            return;
        }

        const progress = Math.min(1, this.elapsed / this.flightDuration);
        Vec3.lerp(this.nextPosition, this.startPosition, this.targetPosition, progress);
        // sin 曲线让炸弹先升高再落下。
        this.nextPosition.y += Math.sin(progress * Math.PI) * BOMB_ARC_HEIGHT;
        this.node.setWorldPosition(this.nextPosition);

        if (progress >= 1) {
            this.context?.spawnExplosion(this.targetPosition, this.config.splashRadius);
            const targets = this.context?.getEnemiesInRadius(this.targetPosition, this.config.splashRadius) || [];
            for (const enemy of targets) {
                enemy.takeDamage(this.config.damage);
            }
            this.node.destroy();
        }
    }
}
