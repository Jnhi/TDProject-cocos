import { _decorator, Component, Vec3 } from 'cc';
import type { BattleContext } from './core/BattleContext';
import type { Enemy } from './Enemy';
import type { TowerConfig, TowerType } from './GameConfig';

const { ccclass } = _decorator;

/** 子弹最长存活时间，超过后自动销毁，避免目标异常时残留。 */
const MAX_LIFETIME = 5;
/** 抛物线炸弹飞行时额外抬起的高度。 */
const BOMB_ARC_HEIGHT = 1.6;
/** 最短飞行时长，防止距离过近时进度瞬间到 1。 */
const MIN_FLIGHT_DURATION = 0.2;
/** 箭矢判定命中的最小距离。 */
const MIN_HIT_DISTANCE = 0.2;
/** 发射时朝向目标的最小有效距离平方。 */
const MIN_AIM_DISTANCE_SQR = 0.000001;

/**
 * 子弹实体。
 *
 * 四种塔共用同一套生命周期，在 update 中按配置的分流：
 * - single：直线追踪目标，接触后造成单体伤害（Archer / Mage）；
 * - splash：抛物线飞行，落点造成范围伤害（Cannon）；
 * - straightSplash：直线追踪目标，-Z 正面朝敌人，命中后造成范围伤害（Frost）。
 */
@ccclass('Projectile')
export class Projectile extends Component {
    private context: BattleContext | null = null;
    private target: Enemy | null = null;
    private towerType: TowerType = 'Archer';
    private config: TowerConfig | null = null;

    private elapsed = 0;
    /** 抛物线炸弹从起点飞到落点的总时长。 */
    private flightDuration = 0;
    private initialized = false;

    private readonly startPosition = new Vec3();
    private readonly targetPosition = new Vec3();
    private readonly nextPosition = new Vec3();
    private readonly direction = new Vec3();

    /** 初始化子弹：记录起点和目标，并在发射瞬间让 -Z 正面朝向敌人。 */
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

        Vec3.subtract(this.direction, this.targetPosition, this.node.worldPosition);
        if (this.direction.lengthSqr() > MIN_AIM_DISTANCE_SQR) {
            this.direction.normalize();
            this.node.forward = this.direction;
        }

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

        if (this.config.projectileMode === 'splash') {
            this.updateSplash();
        } else {
            this.updateSingle(deltaTime);
        }
    }

    /** 直线弹：飞向目标并让 -Z 正面持续对准敌人，命中后按配置结算单体或范围伤害。 */
    private updateSingle(deltaTime: number): void {
        if (!this.target?.isAlive || !this.config) {
            this.node.destroy();
            return;
        }

        Vec3.subtract(this.direction, this.targetPosition, this.node.worldPosition);
        const distance = this.direction.length();
        const movement = this.config.projectileSpeed * deltaTime;

        // 本帧移动距离已覆盖目标，直接判定命中。
        if (distance <= Math.max(MIN_HIT_DISTANCE, movement)) {
            if (this.config.projectileMode === 'straightSplash') {
                this.applySplashDamage(this.targetPosition);
            } else {
                this.target.takeDamage(this.config.damage, this.config.ignoreArmor ?? false);
            }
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

    /** 抛物线范围弹：按固定时长做抛物线插值，落地后造成范围伤害。 */
    private updateSplash(): void {
        if (!this.config) {
            return;
        }

        const progress = Math.min(1, this.elapsed / this.flightDuration);
        Vec3.lerp(this.nextPosition, this.startPosition, this.targetPosition, progress);
        // sin 曲线让炸弹先升高再落下。
        this.nextPosition.y += Math.sin(progress * Math.PI) * BOMB_ARC_HEIGHT;
        this.node.setWorldPosition(this.nextPosition);

        if (progress >= 1) {
            this.applySplashDamage(this.targetPosition);
            this.node.destroy();
        }
    }

    /** 在指定位置播放爆炸并结算范围伤害。 */
    private applySplashDamage(position: Vec3): void {
        const config = this.config;
        if (!config) {
            return;
        }

        this.context?.spawnExplosion(position, config.splashRadius);
        const targets = this.context?.getEnemiesInRadius(position, config.splashRadius) || [];
        const ignoreArmor = config.ignoreArmor ?? false;
        for (const enemy of targets) {
            enemy.takeDamage(config.damage, ignoreArmor);
            if (enemy.isAlive && config.slowFactor !== undefined && config.slowDuration !== undefined) {
                enemy.applySlow(config.slowFactor, config.slowDuration);
            }
        }
    }
}
