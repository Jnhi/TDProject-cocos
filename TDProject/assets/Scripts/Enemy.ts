import { _decorator, Animation, AnimationClip, Component, Vec3 } from 'cc';
import type { BattleContext } from './core/BattleContext';
import type { EnemyConfig } from './GameConfig';
import { findAnimation, playAnimation } from './utils/AnimationUtil';

const { ccclass } = _decorator;

/** 路径段长度小于该值时视为重复点，直接跳过。 */
const SEGMENT_EPSILON = 0.0001;
/** 死亡动画播完后至少等待多久再销毁节点。 */
const DEATH_MIN_DURATION = 0.25;
/** 销毁前的额外缓冲时间，避免动画尾帧被截断。 */
const DEATH_DESTROY_PADDING = 0.1;

/**
 * 怪物实体。
 *
 * 职责：
 * - 沿 GameManager 提供的路径点逐段移动；
 * - 通过 laneOffset 保持出生时的多列队形；
 * - 播放行走 / 死亡动画；
 * - 受到伤害后结算奖励或抵达终点时结算城堡伤害。
 */
@ccclass('Enemy')
export class Enemy extends Component {
    /** 是否存活；死亡或抵达终点后置为 false。 */
    public isAlive = false;
    public maxHp = 0;
    public hp = 0;
    public speed = 0;
    public reward = 0;
    public castleDamage = 1;
    /** 被瞄准点相对脚底的高度。 */
    public aimHeight = 0.5;
    /** 已走过的总距离，用于塔优先攻击最靠前的怪物。 */
    public distanceTravelled = 0;

    private context: BattleContext | null = null;
    private path: Vec3[] = [];
    private segmentIndex = 0;
    /** 当前路径段内已行进的距离。 */
    private segmentDistance = 0;
    /** 相对路径中心线的横向偏移，用于多列队形。 */
    private laneOffset = 0;
    private animation: Animation | null = null;

    private readonly direction = new Vec3(0, 0, 1);
    private readonly nextPosition = new Vec3();

    /**
     * 初始化怪物。
     *
     * @param context       战斗上下文
     * @param config        怪物静态配置
     * @param maxHp         当前波次加成后的血量
     * @param path          路径世界坐标（从出生点依次到终点）
     * @param laneOffset    横向车道偏移
     * @param startDistance 初始行进距离（负数用于在出生点后方排队）
     */
    public initialize(
        context: BattleContext,
        config: EnemyConfig,
        maxHp: number,
        path: Vec3[],
        laneOffset: number,
        startDistance: number,
    ): void {
        this.context = context;
        this.maxHp = maxHp;
        this.hp = maxHp;
        this.speed = config.speed;
        this.reward = config.reward;
        this.castleDamage = config.castleDamage;
        this.aimHeight = config.aimHeight;

        // 拷贝路径，避免多个怪物共享同一份 Vec3 引用。
        this.path = path.map((point) => point.clone());
        this.laneOffset = laneOffset;
        this.segmentDistance = startDistance;
        this.distanceTravelled = startDistance;
        this.isAlive = true;

        this.animation = findAnimation(this.node);
        playAnimation(this.animation, 'Walk', AnimationClip.WrapMode.Loop, 0.1);
        this.updatePosition();
    }

    protected update(deltaTime: number): void {
        if (!this.isAlive || !this.context || this.context.isGameOver || this.context.isCompleted) {
            return;
        }

        // 本帧需要消耗的移动距离，可能跨越多段路径。
        let movement = this.speed * deltaTime;
        this.distanceTravelled += movement;

        while (movement > 0) {
            // 已经走完最后一段，抵达终点。
            if (this.segmentIndex >= this.path.length - 1) {
                this.reachCastle();
                return;
            }

            const start = this.path[this.segmentIndex];
            const end = this.path[this.segmentIndex + 1];
            const segmentLength = Vec3.distance(start, end);

            // 跳过长度为 0 的重复路径点。
            if (segmentLength <= SEGMENT_EPSILON) {
                this.segmentIndex += 1;
                this.segmentDistance = 0;
                continue;
            }

            const remaining = segmentLength - this.segmentDistance;
            if (movement < remaining) {
                // 本帧还没走完当前段。
                this.segmentDistance += movement;
                movement = 0;
            } else {
                // 走完当前段，剩余距离进入下一段。
                movement -= remaining;
                this.segmentIndex += 1;
                this.segmentDistance = 0;
            }
        }

        if (this.segmentIndex >= this.path.length - 1) {
            this.reachCastle();
            return;
        }
        this.updatePosition();
    }

    /** 根据当前路径段与车道偏移刷新世界坐标和朝向。 */
    private updatePosition(): void {
        const start = this.path[this.segmentIndex];
        const end = this.path[this.segmentIndex + 1];
        const segmentLength = Vec3.distance(start, end);

        Vec3.subtract(this.direction, end, start).normalize();
        Vec3.lerp(this.nextPosition, start, end, this.segmentDistance / segmentLength);

        // 车道始终位于当前路径段的侧面，转弯后仍保持队形。
        this.nextPosition.x -= this.direction.z * this.laneOffset;
        this.nextPosition.z += this.direction.x * this.laneOffset;

        this.node.setWorldPosition(this.nextPosition);
        this.node.forward = this.direction;
    }

    /** 获取怪物被瞄准的世界坐标（脚底 + 瞄准高度）。 */
    public getAimPosition(out: Vec3): Vec3 {
        out.set(this.node.worldPosition);
        out.y += this.aimHeight;
        return out;
    }

    /** 受到伤害；血量归零时死亡。 */
    public takeDamage(amount: number): void {
        if (!this.isAlive) {
            return;
        }
        this.hp = Math.max(0, this.hp - amount);
        if (this.hp <= 0) {
            this.die();
        }
    }

    /** 被击杀：通知上下文结算奖励，播放死亡动画后销毁。 */
    private die(): void {
        if (!this.isAlive) {
            return;
        }
        this.isAlive = false;
        this.context?.onEnemyKilled(this);

        const deathDuration = playAnimation(this.animation, 'Death', AnimationClip.WrapMode.Normal, 0.05);
        this.scheduleOnce(
            () => this.node.destroy(),
            Math.max(DEATH_MIN_DURATION, deathDuration) + DEATH_DESTROY_PADDING,
        );
    }

    /** 抵达终点：通知上下文扣城堡耐久，并立即销毁。 */
    private reachCastle(): void {
        if (!this.isAlive) {
            return;
        }
        this.isAlive = false;
        this.context?.onEnemyEscaped(this);
        this.node.destroy();
    }
}
