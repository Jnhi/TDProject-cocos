import { _decorator, Animation, AnimationClip, Component, Node, Vec3, error } from 'cc';
import type { BattleContext } from './core/BattleContext';
import type { Enemy } from './Enemy';
import type { TowerConfig, TowerType } from './GameConfig';
import { findAnimation, playAnimation } from './utils/AnimationUtil';

const { ccclass } = _decorator;

/** 弧度转角度系数。 */
const RAD2DEG = 180 / Math.PI;
/** 判定为"正对目标"的方向平方阈值。 */
const FACING_EPSILON = 0.0001;

/**
 * 防御塔实体。
 *
 * 结构约定：塔身（本组件所在节点）保持静止，只旋转"头部"节点：
 * - 弓箭塔：SM_Tower_Archer_L1_Archer（弓箭手模型）；
 * - 加农炮：SM_Tower_Cannon_L1_Head（炮台头部）。
 * 两个模型正面均为 +Z，因此转向角 = atan2(dx, dz)，让 +Z 轴指向目标。
 *
 * 动画冲突处理：GLB 动画的 rotation 轨道会每帧覆写头部节点的旋转，
 * 因此 initialize 时在头部外面套一个运行时"瞄准包装节点"：
 * - 包装节点：由代码控制瞄准朝向（本类唯一写入点）；
 * - 原头部节点：继续由动画驱动（保留攻击后坐、摆动等表现）。
 * 两层旋转叠加，互不干扰。
 *
 * 头部朝向用最短弧差值 + 指数插值平滑，转身自然且不会绕远路。
 * 开火位置取塔底 + muzzleHeight，不随头部旋转偏移。
 */
@ccclass('Tower')
export class Tower extends Component {
    private context: BattleContext | null = null;
    private towerType: TowerType = 'Archer';
    private config: TowerConfig | null = null;
    private animation: Animation | null = null;
    /** 负责旋转的头部节点（弓箭手 / 炮台）。 */
    private headNode: Node | null = null;
    /** 头部当前朝向角（角度制，0 = 模型默认 +Z 方向）。 */
    private currentYaw = 0;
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

    /** 初始化塔的类型与配置，并按配置名找到头部节点。 */
    public initialize(context: BattleContext, towerType: TowerType, config: TowerConfig): void {
        this.context = context;
        this.towerType = towerType;
        this.config = config;
        this.animation = findAnimation(this.node);

        // 头部节点：套上瞄准包装节点后再旋转，避免动画覆写旋转导致失控。
        const rawHead = this.findHead(this.node, config.headNodeName);
        if (!rawHead) {
            this.headNode = null;
            error(`[TowerDefense] 塔 ${towerType} 未找到头部节点 ${config.headNodeName}，将无法转向。`);
        } else {
            this.headNode = this.createAimWrapper(rawHead);
            // 以预制体摆好的初始朝向为基准（通常为 0）。
            this.currentYaw = this.headNode.eulerAngles.y;
        }

        this.playIdle();
    }

    /**
     * 在动画驱动的头部节点外创建"瞄准包装节点"：
     * - 包装节点继承头部原有的位置与朝向，视觉零变化；
     * - 原头部节点位置归零，旋转完全交给动画；
     * - 动画状态在创建时已按节点对象缓存引用，重新挂父不会让它失效，
     *   动画写原节点局部旋转，代码写包装节点朝向，两层互不覆盖。
     */
    private createAimWrapper(rawHead: Node): Node {
        const parent = rawHead.parent!;

        const wrapper = new Node(`${rawHead.name}_Aim`);
        wrapper.setPosition(rawHead.position);
        wrapper.setRotationFromEuler(rawHead.eulerAngles.x, rawHead.eulerAngles.y, rawHead.eulerAngles.z);

        // 摘下头部节点，让包装节点原地顶替它的兄弟位置。
        const siblingIndex = parent.children.indexOf(rawHead);
        rawHead.parent = null;
        parent.insertChild(wrapper, siblingIndex);

        // 头部原节点交给动画全权驱动：局部位置归零，旋转由动画每帧写入。
        rawHead.setPosition(0, 0, 0);
        rawHead.setRotationFromEuler(0, 0, 0);
        rawHead.parent = wrapper;
        return wrapper;
    }

    /** 深度优先按名称查找子节点（头部可能嵌在 GLB 模型层级深处）。 */
    private findHead(root: Node, name: string): Node | null {
        if (root.name === name) {
            return root;
        }
        for (const child of root.children) {
            const found = this.findHead(child, name);
            if (found) {
                return found;
            }
        }
        return null;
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
     * 头部平滑转向目标。
     * 模型正面为 +Z，而 setRotationFromEuler 的 Y 轴自转角 θ
     * 会让 +Z 轴指向 (sinθ, 0, cosθ)，因此 θ = atan2(dx, dz)。
     */
    private faceTarget(target: Enemy, deltaTime: number): void {
        if (!this.headNode || !this.config) {
            return;
        }

        Vec3.subtract(this.targetDirection, target.node.worldPosition, this.node.worldPosition);
        this.targetDirection.y = 0;
        if (this.targetDirection.lengthSqr() <= FACING_EPSILON) {
            return;
        }

        // 目标朝向角（角度制）+ 手动微调偏移。
        const targetYaw = Math.atan2(this.targetDirection.x, this.targetDirection.z) * RAD2DEG
            + this.config.headYawOffset;

        // 最短弧差值：避免 350° → 10° 这类跳变绕远路。
        let delta = (targetYaw - this.currentYaw) % 360;
        if (delta > 180) {
            delta -= 360;
        } else if (delta < -180) {
            delta += 360;
        }

        // 指数插值平滑转身。
        const blend = 1 - Math.exp(-this.config.headTurnSpeed * deltaTime);
        this.currentYaw += delta * blend;
        this.headNode.setRotationFromEuler(0, this.currentYaw, 0);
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
