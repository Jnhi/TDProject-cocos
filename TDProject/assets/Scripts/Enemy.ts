import { _decorator, Animation, AnimationClip, Component, Vec3 } from 'cc';
import type { BattleContext } from './core/BattleContext';
import { ENEMY_MOTION_CONFIG } from './GameConfig';
import type { EnemyConfig } from './GameConfig';
import { findAnimation, playAnimation } from './utils/AnimationUtil';

const { ccclass } = _decorator;

/** 区间内随机小数。 */
function randBetween(min: number, max: number): number {
    return min + Math.random() * (max - min);
}

/** 将数值限制在区间内。 */
function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** 路径段长度小于该值时视为重复点，直接跳过。 */
const SEGMENT_EPSILON = 0.0001;
/** 死亡动画播完后至少等待多久再销毁节点。 */
const DEATH_MIN_DURATION = 0.25;
/** 销毁前的额外缓冲时间，避免动画尾帧被截断。 */
const DEATH_DESTROY_PADDING = 0.1;
/** 受击动画播回 Walk 的最长等待，防止 Hit 剪辑过长卡住。 */
const HIT_RESUME_MAX = 0.6;

/**
 * 怪物实体。
 *
 * 移动模型：纵向（沿路径）与横向（车道内）解耦。
 * - 纵向：按 speed * 个体差异 推进全局行进距离，保证塔防节奏可控；
 * - 横向：formation 车道 + 群体避让，全部是路径侧向偏移，
 *   被走廊半宽兜底，不会跑出地图或挡住行进。
 *
 * 转弯表现：
 * - 路径方向在拐角前后 cornerSmoothDistance 范围内线性过渡（圆角效果），
 *   位置与横向车道都跟随这个连续方向，拐点不再生硬切换；
 * - 身体朝向再用指数插值跟随过渡后的方向，双重平滑后转弯自然。
 *
 * 受击反馈：播放 Hit 动画并短暂减速（模型没有 Hit 剪辑时自动跳过）。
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
    private animation: Animation | null = null;

    // ===================== 路径预计算 =====================
    /** 每段路径的单位方向（initialize 时预计算）。 */
    private segmentDirections: Vec3[] = [];
    /** 各路径点的累计行进距离（initialize 时预计算）。 */
    private cumulativeDistances: number[] = [];

    // ===================== 个体差异 =====================
    /** 个体速度倍率，出生时随机。 */
    private speedJitter = 1;
    /** 脚步动画基础播放速度，与个体速度匹配。 */
    private walkAnimSpeed = 1;

    // ===================== 横向行为状态 =====================
    /** 出生时 formation 分配的车道偏移（避让围绕它进行）。 */
    private lateralBase = 0;
    /** 当前实际横向偏移，平滑趋近目标。 */
    private lateralOffset = 0;

    // ===================== 受击反馈 =====================
    /** 受击减速剩余时间。 */
    private flinchTimer = 0;

    // ===================== 复用临时向量 =====================
    /** 当前平滑后的路径方向。 */
    private readonly direction = new Vec3(0, 0, 1);
    /** 实际身体朝向（平滑跟随 direction）。 */
    private readonly currentForward = new Vec3(0, 0, 1);
    private readonly nextPosition = new Vec3();
    private readonly separationPush = new Vec3();

    /** 受击结束后切回行走动画。 */
    private readonly resumeWalk = () => {
        if (this.isAlive) {
            playAnimation(this.animation, 'Walk', AnimationClip.WrapMode.Loop, 0.1, this.walkAnimSpeed);
        }
    };

    /**
     * 初始化怪物。
     *
     * @param context       战斗上下文
     * @param config        怪物静态配置
     * @param maxHp         当前波次加成后的血量
     * @param path          路径世界坐标（从出生点依次到终点）
     * @param laneOffset    formation 分配的车道偏移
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

        // 个体差异：速度与动画速度同步随机，避免滑步。
        const motion = ENEMY_MOTION_CONFIG;
        this.speedJitter = randBetween(motion.speedJitterMin, motion.speedJitterMax);
        this.walkAnimSpeed = randBetween(motion.walkAnimSpeedMin, motion.walkAnimSpeedMax);

        // 横向初始状态：站在 formation 车道上。
        this.lateralBase = laneOffset;
        this.lateralOffset = laneOffset;

        // 拷贝路径，避免多个怪物共享同一份 Vec3 引用。
        this.path = path.map((point) => point.clone());
        this.precomputePath();
        // 出生错峰：同批怪前后略微拉开，不再整齐划一。
        this.segmentDistance = startDistance + randBetween(-motion.spawnStagger, motion.spawnStagger);
        this.distanceTravelled = this.segmentDistance;
        this.isAlive = true;

        this.animation = findAnimation(this.node);
        playAnimation(this.animation, 'Walk', AnimationClip.WrapMode.Loop, 0.1, this.walkAnimSpeed);
        this.updateDirection();
        this.updatePosition();
        // 出生时直接面向路径方向，不做平滑。
        this.currentForward.set(this.direction);
    }

    /** 预计算每段方向与各点累计距离，供行进与拐角平滑使用。 */
    private precomputePath(): void {
        this.segmentDirections = [];
        this.cumulativeDistances = [0];

        for (let index = 0; index < this.path.length - 1; index += 1) {
            const start = this.path[index];
            const end = this.path[index + 1];
            const segmentLength = Vec3.distance(start, end);
            this.cumulativeDistances.push(this.cumulativeDistances[index] + segmentLength);

            // 零长度段不会被走到（update 中会跳过），方向随便给一个占位。
            const direction = new Vec3(0, 0, 1);
            if (segmentLength > SEGMENT_EPSILON) {
                Vec3.subtract(direction, end, start).normalize();
            }
            this.segmentDirections.push(direction);
        }
    }

    protected update(deltaTime: number): void {
        if (!this.isAlive || !this.context || this.context.isGameOver || this.context.isCompleted) {
            return;
        }

        if (this.flinchTimer > 0) {
            this.flinchTimer = Math.max(0, this.flinchTimer - deltaTime);
        }

        // 1. 纵向推进：个体速度差异 + 受击减速。
        const slowFactor = this.flinchTimer > 0 ? ENEMY_MOTION_CONFIG.hitSlowFactor : 1;
        let movement = this.speed * this.speedJitter * slowFactor * deltaTime;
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

        // 2. 计算拐角过渡后的路径方向（位置与朝向共用）。
        this.updateDirection();

        // 3. 横向：群体避让推力平滑叠加到车道偏移上。
        this.updateLateral(deltaTime);

        // 4. 位置按"段内进度 + 横向偏移"刷新，朝向再平滑一次。
        this.updatePosition();
        this.smoothFacing(deltaTime);
    }

    /**
     * 拐角平滑：在拐角前后 cornerSmoothDistance 范围内，
     * 将前后两段方向线性混合，方向随行进连续旋转。
     * 跨过拐点时两侧公式在拐角处都取 t=0.5，方向完全连续。
     */
    private updateDirection(): void {
        const radius = ENEMY_MOTION_CONFIG.cornerSmoothDistance;
        const index = this.segmentIndex;
        const travelled = this.cumulativeDistances[index] + this.segmentDistance;

        // 默认取当前段方向。
        this.direction.set(this.segmentDirections[index]);

        // 后方拐角（上一段 → 当前段）：完成过渡的后半程（t: 0.5 → 1）。
        if (index > 0) {
            const corner = this.cumulativeDistances[index];
            const exit = corner + radius;
            if (travelled < exit) {
                const t = 0.5 + 0.5 * (travelled - corner) / radius;
                Vec3.lerp(this.direction, this.segmentDirections[index - 1], this.segmentDirections[index], t).normalize();
            }
        }

        // 前方拐角（当前段 → 下一段）：提前开始过渡的前半程（t: 0 → 0.5）。
        const next = index + 1;
        if (next < this.segmentDirections.length) {
            const corner = this.cumulativeDistances[next];
            const enter = corner - radius;
            if (travelled > enter) {
                const t = 0.5 * (travelled - enter) / radius;
                Vec3.lerp(this.direction, this.segmentDirections[index], this.segmentDirections[next], t).normalize();
            }
        }
    }

    /**
     * 横向行为：群体避让推力换算成路径横向分量，
     * 与 formation 车道合成目标后平滑趋近（走廊半宽兜底）。
     */
    private updateLateral(deltaTime: number): void {
        const motion = ENEMY_MOTION_CONFIG;

        // 群体避让：周围怪物的世界推力只取横向分量，纵向行进不受影响。
        let lateralPush = 0;
        if (this.context && motion.separationRadius > 0) {
            this.context.getSeparationPush(
                this,
                this.node.worldPosition,
                motion.separationRadius,
                this.separationPush,
            );
            // 路径右方向 = (direction.z, 0, -direction.x)；
            // 车道偏移沿"负右方向"生效，因此这里取负点积。
            const pushAlongRight = this.separationPush.x * this.direction.z
                - this.separationPush.z * this.direction.x;
            lateralPush = -pushAlongRight;
        }

        const target = clamp(
            this.lateralBase + lateralPush,
            -motion.corridorHalfWidth,
            motion.corridorHalfWidth,
        );
        const blend = 1 - Math.exp(-motion.lateralResponsiveness * deltaTime);
        this.lateralOffset += (target - this.lateralOffset) * blend;
    }

    /** 根据当前路径段与横向偏移刷新世界坐标（方向已由 updateDirection 平滑）。 */
    private updatePosition(): void {
        const start = this.path[this.segmentIndex];
        const end = this.path[this.segmentIndex + 1];
        const segmentLength = Vec3.distance(start, end);

        Vec3.lerp(this.nextPosition, start, end, this.segmentDistance / segmentLength);

        // 车道始终位于当前路径段的侧面，转弯时随平滑方向同步摆动。
        this.nextPosition.x -= this.direction.z * this.lateralOffset;
        this.nextPosition.z += this.direction.x * this.lateralOffset;

        this.node.setWorldPosition(this.nextPosition);
    }

    /** 身体朝向用指数插值平滑跟随过渡后的路径方向。 */
    private smoothFacing(deltaTime: number): void {
        const blend = 1 - Math.exp(-ENEMY_MOTION_CONFIG.turnSmoothness * deltaTime);
        Vec3.lerp(this.currentForward, this.currentForward, this.direction, blend).normalize();
        this.node.forward = this.currentForward;
    }

    /** 获取怪物被瞄准的世界坐标（脚底 + 瞄准高度）。 */
    public getAimPosition(out: Vec3): Vec3 {
        out.set(this.node.worldPosition);
        out.y += this.aimHeight;
        return out;
    }

    /** 受到伤害；血量归零时死亡，否则播放受击反馈。 */
    public takeDamage(amount: number): void {
        if (!this.isAlive) {
            return;
        }
        this.hp = Math.max(0, this.hp - amount);
        if (this.hp <= 0) {
            this.die();
            return;
        }
        this.flinch();
    }

    /**
     * 受击反馈：播放 Hit 动画并短暂减速。
     * 模型没有 Hit 剪辑时 playAnimation 返回 0，直接跳过，不影响移动。
     */
    private flinch(): void {
        const motion = ENEMY_MOTION_CONFIG;
        if (motion.hitSlowDuration <= 0) {
            return;
        }

        const hitDuration = playAnimation(this.animation, 'Hit', AnimationClip.WrapMode.Normal, 0.05);
        if (hitDuration <= 0) {
            return;
        }

        this.flinchTimer = motion.hitSlowDuration;
        this.unschedule(this.resumeWalk);
        this.scheduleOnce(this.resumeWalk, Math.min(hitDuration, HIT_RESUME_MAX));
    }

    /** 被击杀：通知上下文结算奖励，播放死亡动画后销毁。 */
    private die(): void {
        if (!this.isAlive) {
            return;
        }
        this.isAlive = false;
        this.context?.onEnemyKilled(this);

        this.unschedule(this.resumeWalk);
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
