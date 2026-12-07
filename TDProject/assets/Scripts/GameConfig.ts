/**
 * 游戏配置（数据层）。
 *
 * 所有可调数值集中在此文件，逻辑代码不再散落魔法数字：
 * - 类型定义：怪物类型、塔类型；
 * - 实体配置：血量、速度、伤害、射程等；
 * - 波次配置：每波由哪些批次组成、血量倍率、批次间隔；
 * - 关卡与相机参数。
 *
 * 新增内容时优先改这里，配合 AssetLibrary 的路径加载即可复用。
 */

export type EnemyType = 'Goblin' | 'Skeleton' | 'Wolf' | 'Orc' | 'Bat' | 'Slime' | 'Golem';
export type TowerType = 'Archer' | 'Cannon';

/** 怪物配置：一个类型的全部静态属性。 */
export interface EnemyConfig {
    /** resources 下的预制体相对路径。 */
    prefabPath: string;
    maxHp: number;
    speed: number;
    /** 击杀奖励金币。 */
    reward: number;
    /** 抵达终点时对城堡造成的伤害。 */
    castleDamage: number;
    /** 被攻击时瞄准点相对脚底的高度。 */
    aimHeight: number;
}

/** 防御塔配置：建造费用、攻击参数与动画名称。 */
export interface TowerConfig {
    prefabPath: string;
    projectilePath: string;
    cost: number;
    damage: number;
    range: number;
    /** 两次攻击的间隔（秒）。 */
    attackInterval: number;
    projectileSpeed: number;
    /** 炸弹溅射半径，0 表示单体伤害。 */
    splashRadius: number;
    /** 塔口相对塔底的高度。 */
    muzzleHeight: number;
    /** 待机动画名，空字符串表示没有。 */
    idleAnimation: string;
    attackAnimation: string;
}

/** 金币掉落飞UI特效配置。 */
export interface CoinDropConfig {
    /** resources 下金币预制体相对路径。 */
    prefabPath: string;
    /** 每次击杀生成的最少 / 最多金币数。 */
    minCoins: number;
    maxCoins: number;
    /** 每枚金币代表的奖励额度，用于按奖励换算数量。 */
    rewardPerCoin: number;
    /** 掉落段时长与飞UI段时长（秒）。 */
    dropDuration: number;
    flyDuration: number;
    /** 掉落弹起高度与落地高度。 */
    dropHeight: number;
    groundHeight: number;
    /** 金币散落半径与逐枚延迟（秒）。 */
    spread: number;
    stagger: number;
    /** UI 目标点在主相机射线上的距离，越近越靠前显示。 */
    targetDistance: number;
    /** 起始 / 飞到 HUD 时的缩放。 */
    startScale: number;
    endScale: number;
    /** 旋转速度（度/秒）。 */
    spinSpeed: number;
    /** 同屏最多金币数。 */
    maxActiveCoins: number;
}

/** 敌人 3D 血条配置。 */
export interface EnemyHealthBarConfig {
    /** resources 下 barHp 预制体相对路径。 */
    prefabPath: string;
    /** 血条根节点的整体缩放。 */
    rootScale: number;
    /** 血条中心相对怪物瞄准点的额外抬高。 */
    heightOffset: number;
}

/** 炸弹爆炸粒子配置：粒子属性都在 prefab 中调，这里只保留调度参数。 */
export interface ExplosionConfig {
    /** resources 下粒子预制体相对路径。 */
    prefabPath: string;
    /** 同屏最多同时存在的爆炸数量。 */
    maxActive: number;
}

/** 一波中的一批怪物。 */
export interface WaveBatch {
    enemyType: EnemyType;
    count: number;
}

/** 单个波次的配置。 */
export interface WaveConfig {
    /** 该波怪物的血量倍率。 */
    hpMultiplier: number;
    /** 同波内两批之间的间隔（秒）。 */
    batchInterval: number;
    batches: WaveBatch[];
}

// ===================== 全局数值 =====================
export const INITIAL_COINS = 200;
export const INITIAL_CASTLE_HP = 20;
/** 进入关卡后多久开始第一波。 */
export const FIRST_WAVE_DELAY = 4;
/** 一波清空后多久开始下一波。 */
export const NEXT_WAVE_DELAY = 4;

// ===================== 刷怪阵型 =====================
// 同一批怪物同时生成，以四列多排阵型避免在出生点重叠。
export const FORMATION_COLUMNS = 4;
export const FORMATION_LANE_SPACING = 0.42;
export const FORMATION_ROW_SPACING = 0.85;

// ===================== 怪物灵动行为 =====================
// 让怪物摆脱"复制粘贴式"行军：个体差异、动作顺滑、群体避让、受击反馈。
// 全部为横向行为，纵向行进节奏不受影响，不影响塔防平衡。
export const ENEMY_MOTION_CONFIG = {
    /** 个体速度倍率范围（1 = 配置表标称速度），让每只怪快慢不一。 */
    speedJitterMin: 0.88,
    speedJitterMax: 1.12,
    /** 脚步动画播放速度范围，与个体速度联动，避免"滑步"。 */
    walkAnimSpeedMin: 0.9,
    walkAnimSpeedMax: 1.15,
    /** 转向平滑度：身体朝向跟随路径方向的快慢（指数插值系数）。 */
    turnSmoothness: 5,
    /** 拐角平滑半径：拐角前后该距离内路径方向线性过渡，位置朝向同步转弯。 */
    cornerSmoothDistance: 1.2,
    /** 横向走廊半宽：怪物偏离路径中心线的上限。 */
    corridorHalfWidth: 0.4,
    /** 横向响应速度：避让推力向目标靠拢的快慢。 */
    lateralResponsiveness: 6,
    /** 群体避让：检测半径与推挤强度。 */
    separationRadius: 0.2,
    separationStrength: 0.4,
    /** 受击：短暂减速的持续时间与速度比例。 */
    hitSlowDuration: 0.35,
    hitSlowFactor: 0.45,
    /** 出生时行进距离的随机错峰幅度，避免同批怪整齐划一。 */
    spawnStagger: 0.15,
} as const;

// ===================== 关卡路径 =====================
// 按顺序连接成怪物行进路线，坐标在运行时读取节点世界坐标。
export const PATH_NODE_NAMES: readonly string[] = [
    'Node/Door',
    'Node/Road/point1',
    'Node/Road/point2',
    'Node/Road/point3',
    'Node/Road/point4',
    'Node/Road/point5',
    'Node/EndDoor',
];

// ===================== 相机控制 =====================
// 距离越小画面越近，启动时自动使用 maxDistance。
export const CAMERA_CONFIG = {
    minDistance: 10,
    maxDistance: 26.152,
    mouseWheelZoomStep: 2,
    pinchZoomSpeed: 0.05,
    zoomSmoothness: 12,
    dragSpeed: 0.015,
    dragThreshold: 5,
    clickSuppressionMs: 150,
    groundHeight: 0,
    dragBounds: {
        minX: 0,
        maxX: 18,
        minZ: 0,
        maxZ: 18,
    },
};

// ===================== 金币掉落特效 =====================
export const COIN_DROP_CONFIG: CoinDropConfig = {
    prefabPath: 'TowerFabs/Coin',
    minCoins: 3,
    maxCoins: 5,
    rewardPerCoin: 8,
    dropDuration: 0.38,
    flyDuration: 0.78,
    dropHeight: 0.65,
    groundHeight: CAMERA_CONFIG.groundHeight,
    spread: 0.45,
    stagger: 0.05,
    targetDistance: 5,
    startScale: 0.45,
    endScale: 0.08,
    spinSpeed: 620,
    maxActiveCoins: 80,
};

// ===================== 敌人 3D 血条 =====================
export const ENEMY_HEALTH_BAR_CONFIG: EnemyHealthBarConfig = {
    prefabPath: 'barHp',
    rootScale: 1,
    heightOffset: 0.1,
};

// ===================== 炸弹爆炸粒子 =====================
export const EXPLOSION_CONFIG: ExplosionConfig = {
    prefabPath: 'Vfx/ExplosionParticle',
    maxActive: 12,
};

// ===================== 怪物数值 =====================
export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
    Goblin: { prefabPath: 'EnemyFabs/Goblin', maxHp: 60, speed: 1.4, reward: 8, castleDamage: 1, aimHeight: 0.55 },
    Skeleton: { prefabPath: 'EnemyFabs/Skeleton', maxHp: 100, speed: 1.1, reward: 11, castleDamage: 1, aimHeight: 0.6 },
    Wolf: { prefabPath: 'EnemyFabs/Wolf', maxHp: 75, speed: 2.1, reward: 11, castleDamage: 1, aimHeight: 0.45 },
    Orc: { prefabPath: 'EnemyFabs/Orc', maxHp: 220, speed: 0.95, reward: 20, castleDamage: 2, aimHeight: 0.75 },
    Bat: { prefabPath: 'EnemyFabs/Bat', maxHp: 70, speed: 1.9, reward: 10, castleDamage: 1, aimHeight: 0.8 },
    Slime: { prefabPath: 'EnemyFabs/Slime', maxHp: 160, speed: 0.8, reward: 15, castleDamage: 1, aimHeight: 0.4 },
    Golem: { prefabPath: 'EnemyFabs/Golem', maxHp: 450, speed: 0.65, reward: 35, castleDamage: 3, aimHeight: 0.9 },
};

// ===================== 防御塔数值 =====================
export const TOWER_CONFIGS: Record<TowerType, TowerConfig> = {
    Archer: {
        prefabPath: 'TowerFabs/ArcherTower',
        projectilePath: 'TowerFabs/Arrow',
        cost: 70,
        damage: 25,
        range: 5.5,
        attackInterval: 0.65,
        projectileSpeed: 18,
        splashRadius: 0,
        muzzleHeight: 1.25,
        idleAnimation: 'Idle',
        attackAnimation: 'Attack',
    },
    Cannon: {
        prefabPath: 'TowerFabs/CannonTower',
        projectilePath: 'TowerFabs/Bomb',
        cost: 100,
        damage: 55,
        range: 4.8,
        attackInterval: 1.5,
        projectileSpeed: 9,
        splashRadius: 1.8,
        muzzleHeight: 1.35,
        idleAnimation: '',
        attackAnimation: 'Fire',
    },
};

// ===================== 波次编排 =====================
// 第一波: 第一批即生成 5 只，之后每批间隔 5 秒，总计 40 只。
export const WAVE_CONFIGS: WaveConfig[] = [
    {
        hpMultiplier: 1,
        batchInterval: 5,
        batches: [
            { enemyType: 'Goblin', count: 5 },
            { enemyType: 'Goblin', count: 10 },
            { enemyType: 'Goblin', count: 15 },
            { enemyType: 'Goblin', count: 20 },
        ],
    },
    {
        hpMultiplier: 1.1,
        batchInterval: 5,
        batches: [
            { enemyType: 'Skeleton', count: 10 },
            { enemyType: 'Goblin', count: 15 },
            { enemyType: 'Wolf', count: 10 },
            { enemyType: 'Skeleton', count: 15 },
        ],
    },
    {
        hpMultiplier: 1.25,
        batchInterval: 5,
        batches: [
            { enemyType: 'Wolf', count: 15 },
            { enemyType: 'Orc', count: 10 },
            { enemyType: 'Slime', count: 15 },
            { enemyType: 'Skeleton', count: 20 },
        ],
    },
    {
        hpMultiplier: 1.4,
        batchInterval: 5,
        batches: [
            { enemyType: 'Bat', count: 15 },
            { enemyType: 'Slime', count: 15 },
            { enemyType: 'Orc', count: 15 },
            { enemyType: 'Golem', count: 5 },
        ],
    },
    {
        hpMultiplier: 1.6,
        batchInterval: 5,
        batches: [
            { enemyType: 'Wolf', count: 20 },
            { enemyType: 'Orc', count: 20 },
            { enemyType: 'Golem', count: 10 },
            { enemyType: 'Skeleton', count: 20 },
        ],
    },
];
