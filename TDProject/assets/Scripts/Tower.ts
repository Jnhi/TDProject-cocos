import { _decorator, Animation, AnimationClip, Component, Vec3 } from 'cc';
import type { BattleContext } from './core/BattleContext';
import type { Enemy } from './Enemy';
import type { TowerConfig, TowerType } from './GameConfig';
import { findAnimation, playAnimation } from './utils/AnimationUtil';

const { ccclass } = _decorator;

/**
 * 防御塔实体。
 *
 * 职责：
 * - 按配置间隔在射程内索敌；
 * - 面向目标并播放攻击动画；
 * - 通过战斗上下文生成子弹。
 *
 * 塔本身不知道子弹如何飞行，具体逻辑在 Projectile 中。
 */
@ccclass('Tower')
export class Tower extends Component {
    private context: BattleContext | null = null;
    private towerType: TowerType = 'Archer';
    private config: TowerConfig | null = null;
    private animation: Animation | null = null;
    /** 距离下次可攻击还剩多少秒。 */
    private cooldown = 0;

    private readonly targetDirection = new Vec3();
    private readonly muzzlePosition = new Vec3();

    /** 攻击动画结束后切回待机动画。 */
    private readonly playIdle = () => {
        if (this.config?.idleAnimation) {
            playAnimation(this.animation, this.config.idleAnimation, AnimationClip.WrapMode.Loop, 0.1);
        }
    };

    /** 初始化塔的类型与配置。 */
    public initialize(context: BattleContext, towerType: TowerType, config: TowerConfig): void {
        this.context = context;
        this.towerType = towerType;
        this.config = config;
        this.animation = findAnimation(this.node);
        this.playIdle();
    }

    protected update(deltaTime: number): void {
        if (!this.context || !this.config || this.context.isGameOver || this.context.isCompleted) {
            return;
        }

        this.cooldown = Math.max(0, this.cooldown - deltaTime);

        const target = this.context.findTarget(this.node.worldPosition, this.config.range);
        if (!target) {
            return;
        }

        this.faceTarget(target);

        if (this.cooldown <= 0) {
            this.fire(target);
            this.cooldown = this.config.attackInterval;
        }
    }

    /** 只在水平面上转向目标，避免塔体前后倾倒。 */
    private faceTarget(target: Enemy): void {
        Vec3.subtract(this.targetDirection, target.node.worldPosition, this.node.worldPosition);
        this.targetDirection.y = 0;
        if (this.targetDirection.lengthSqr() > 0.0001) {
            this.node.forward = this.targetDirection.normalize();
        }
    }

    /** 开火：生成子弹，播放攻击动画，并在合适的时机切回待机。 */
    private fire(target: Enemy): void {
        if (!this.context || !this.config) {
            return;
        }

        this.muzzlePosition.set(this.node.worldPosition);
        this.muzzlePosition.y += this.config.muzzleHeight;
        this.context.spawnProjectile(this.towerType, this.config, target, this.muzzlePosition);

        this.unschedule(this.playIdle);
        const attackDuration = playAnimation(this.animation, this.config.attackAnimation, AnimationClip.WrapMode.Normal, 0);
        if (this.config.idleAnimation) {
            const idleDelay = Math.min(
                attackDuration || this.config.attackInterval,
                this.config.attackInterval * 0.8,
            );
            this.scheduleOnce(this.playIdle, idleDelay);
        }
    }
}
