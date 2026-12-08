import { _decorator, Animation, AnimationClip, Component, find, Node, Vec3 } from 'cc';
import type { BattleContext } from './core/BattleContext';
import type { Enemy } from './Enemy';
import type { TowerConfig, TowerLevel, TowerType } from './GameConfig';
import { findAnimation, playAnimation } from './utils/AnimationUtil';

const { ccclass } = _decorator;

/** 弧度转角度系数。 */
const RAD2DEG = 180 / Math.PI;
/** 判定为"正对目标"的方向平方阈值。 */
const FACING_EPSILON = 0.0001;
/** 塔身旋转速度：越大转得越快（指数插值系数）。 */
const TOWER_TURN_SPEED = 8;
/** 塔 prefab 内播放特效的挂点名。 */
const EFFECT_NODE_NAME = 'EffectNode';
/** 塔 prefab 内生成子弹的挂点名。 */
const SHOOT_NODE_NAME = 'ShootNode';

/**
 * 防御塔实体。
 *
 * 当前方案：直接旋转塔身整体。等后续骨骼动画优化完成后，
 * 可以切回到只旋转头部节点的方案（头部节点名在 GameConfig 里预留）。
 *
 * 模型正面为 +Z，因此 Y 轴自转角 θ = atan2(dx, dz)，
 * 让 +Z 轴（模型正面）指向目标。
 *
 * 朝向用最短弧差值 + 指数插值平滑，转身自然且不会绕远路。
 * 开火特效优先取 prefab 的 EffectNode，子弹生成优先取 ShootNode；
 * 节点缺失时回退到塔底 + muzzleHeight。
 */
@ccclass('Tower')
export class Tower extends Component {
    private context: BattleContext | null = null;
    private towerType: TowerType = 'Archer';
    private level: TowerLevel = 1;
    private config: TowerConfig | null = null;
    private animation: Animation | null = null;
    private effectNode: Node | null = null;
    private shootNode: Node | null = null;
    /** 当前塔身朝向角（角度制，0 = 模型默认 +Z 方向）。 */
    private currentYaw = 0;
    /** 距离下次可攻击还剩多少秒。 */
    private cooldown = 0;

    private readonly targetDirection = new Vec3();
    private readonly effectPosition = new Vec3();
    private readonly shootPosition = new Vec3();

    /** 攻击动画结束后切回待机动画。 */
    private readonly playIdle = () => {
        if (this.config?.idleAnimation) {
            playAnimation(this.animation, this.config.idleAnimation, AnimationClip.WrapMode.Loop, 0.1);
        }
    };

    /** 播放攻击动画，并在合适时机切回待机。 */
    private readonly playAttack = () => {
        if (!this.config) {
            return;
        }
        const attackDuration = playAnimation(
            this.animation,
            this.config.attackAnimation,
            AnimationClip.WrapMode.Normal,
            0,
        );
        if (this.config.idleAnimation) {
            const idleDelay = Math.min(
                attackDuration || this.config.attackInterval,
                this.config.attackInterval * 0.8,
            );
            this.scheduleOnce(this.playIdle, idleDelay);
        }
    };

    /** 塔类型，供详情面板与回收结算读取。 */
    public get kind(): TowerType {
        return this.towerType;
    }

    /** 当前等级，供详情面板与升级流程读取。 */
    public get currentLevel(): TowerLevel {
        return this.level;
    }

    /** 初始化塔的类型、等级与配置，缓存 prefab 挂点和当前朝向。 */
    public initialize(
        context: BattleContext,
        towerType: TowerType,
        config: TowerConfig,
        level: TowerLevel = 1,
    ): void {
        this.context = context;
        this.towerType = towerType;
        this.level = level;
        this.config = config;
        this.animation = findAnimation(this.node);
        this.effectNode = find(EFFECT_NODE_NAME, this.node);
        this.shootNode = find(SHOOT_NODE_NAME, this.node);
        this.currentYaw = this.node.eulerAngles.y;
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

        this.faceTarget(target, deltaTime);

        if (this.cooldown <= 0) {
            this.fire(target);
            this.cooldown = this.config.attackInterval;
        }
    }

    /**
     * 塔身整体平滑转向目标。
     * 模型正面为 +Z，setRotationFromEuler(0, θ, 0) 会让 +Z 轴指向 (sinθ, 0, cosθ)，
     * 因此 θ = atan2(dx, dz)。
     */
    private faceTarget(target: Enemy, deltaTime: number): void {
        Vec3.subtract(this.targetDirection, target.node.worldPosition, this.node.worldPosition);
        this.targetDirection.y = 0;
        if (this.targetDirection.lengthSqr() <= FACING_EPSILON) {
            return;
        }

        // 目标朝向角（角度制）。
        const targetYaw = Math.atan2(this.targetDirection.x, this.targetDirection.z) * RAD2DEG;

        // 最短弧差值：避免 350° → 10° 这类跳变绕远路。
        let delta = (targetYaw - this.currentYaw) % 360;
        if (delta > 180) {
            delta -= 360;
        } else if (delta < -180) {
            delta += 360;
        }

        // 指数插值平滑转身。
        const blend = 1 - Math.exp(-TOWER_TURN_SPEED * deltaTime);
        this.currentYaw += delta * blend;
        this.node.setRotationFromEuler(0, this.currentYaw, 0);
    }

    /** 开火：按 prefab 挂点生成子弹，播放攻击动画，并在合适时机切回待机。 */
    private fire(target: Enemy): void {
        if (!this.context || !this.config) {
            return;
        }

        if (this.shootNode) {
            this.shootPosition.set(this.shootNode.worldPosition);
        } else {
            this.shootPosition.set(this.node.worldPosition);
            this.shootPosition.y += this.config.muzzleHeight;
        }

        if (this.effectNode) {
            this.effectPosition.set(this.effectNode.worldPosition);
        } else {
            this.effectPosition.set(this.shootPosition);
        }

        this.context.spawnProjectile(
            this.towerType,
            this.config,
            target,
            this.effectPosition,
            this.shootPosition,
        );

        // 聚气塔的攻击动画延后到真正发射时播放。
        this.unschedule(this.playAttack);
        this.unschedule(this.playIdle);
        if (this.config.chargeDuration > 0) {
            this.scheduleOnce(this.playAttack, this.config.chargeDuration);
        } else {
            this.playAttack();
        }
    }
}
