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

export type EnemyType = 'Goblin' | 'Skeleton' | 'Wolf' | 'Orc' | 'Bat' | 'Slime' | 'Golem' | 'StoneGolemBoss';
export type TowerType = 'Archer' | 'Cannon' | 'Mage' | 'Frost';
export type TowerLevel = 1 | 2 | 3;

export const TOWER_MIN_LEVEL = 1;
export const TOWER_MAX_LEVEL = 3;
/** 回收返还已投入金币（建造费 + 升级费）的比例。 */
export const TOWER_SELL_REFUND_RATIO = 0.6;

/** 音效 ID：玩法代码只依赖 ID，不依赖具体资源路径。 */
export type SoundId = 'build' | 'upgrade' | 'recycle' | 'enemyKilled' | 'enemyEscaped' | 'waveStart' | 'frostCharge';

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
    /** 血条上显示的敌人名称，Boss 专用。 */
    displayName?: string;
    /** 是否为 Boss；Boss 会启用阶段切换与召唤逻辑。 */
    isBoss?: boolean;
    /** 固定减伤值，仅对非穿透伤害生效。 */
    armor?: number;
    /** 减速抗性，0 表示完全受控，1 表示免疫。 */
    slowResist?: number;
    /** 波次血量倍率不生效，直接使用该固定血量。 */
    hpOverride?: number;
    /** Boss 生成时的整体缩放。 */
    bossScale?: number;
}

/** 防御塔从当前等级升到下一级所需的一步配置。 */
export interface TowerUpgradeStep {
    /** 升级后使用的预制体，模型来自 TowerFabs 中对应的 L2/L3 预制体。 */
    prefabPath: string;
    cost: number;
    damageMultiplier: number;
    rangeMultiplier: number;
    attackIntervalMultiplier: number;
    muzzleHeight: number;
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
    /** 子弹行为：single=直线追踪单体，splash=抛物线范围伤害，straightSplash=直线追踪范围伤害。 */
    projectileMode: 'single' | 'splash' | 'straightSplash';
    /** 发射前的聚气时长（秒），0 表示直接发射。 */
    chargeDuration: number;
    /** 溅射半径，0 表示单体伤害。 */
    splashRadius: number;
    /** 命中后施加的减速比例（0.65 表示剩余 65% 移速）。 */
    slowFactor?: number;
    /** 减速持续时间（秒）。 */
    slowDuration?: number;
    /** 伤害是否无视护甲。 */
    ignoreArmor?: boolean;
    /** 挂点缺失时使用的备用发射高度。 */
    muzzleHeight: number;
    /** 待机动画名，空字符串表示没有。 */
    idleAnimation: string;
    attackAnimation: string;
    /** 索引 0 = L1→L2，索引 1 = L2→L3。 */
    upgrades: readonly TowerUpgradeStep[];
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
export const FIRST_WAVE_DELAY = 8;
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

// ===================== 冰霜塔聚气粒子 =====================
// 粒子属性都在 prefab 中调，这里只保留资源路径。
export const FROST_CHARGE_CONFIG = {
    prefabPath: 'Vfx/FrostChargeParticle',
};

// ===================== 音效资源 =====================
// 项目目前没有音频文件；填入 resources 下的 AudioClip 路径即可启用，
// 未配置的 ID 会被 SoundLayer 静默跳过，不影响玩法。
export const SOUND_PATHS: Partial<Record<SoundId, string>> = {};

// ===================== 怪物数值 =====================
export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
    Goblin: { prefabPath: 'EnemyFabs/Goblin', maxHp: 60, speed: 1.4, reward: 8, castleDamage: 1, aimHeight: 0.55 },
    Skeleton: { prefabPath: 'EnemyFabs/Skeleton', maxHp: 100, speed: 1.1, reward: 11, castleDamage: 1, aimHeight: 0.6 },
    Wolf: { prefabPath: 'EnemyFabs/Wolf', maxHp: 75, speed: 2.1, reward: 11, castleDamage: 1, aimHeight: 0.45 },
    Orc: { prefabPath: 'EnemyFabs/Orc', maxHp: 220, speed: 0.95, reward: 20, castleDamage: 2, aimHeight: 0.75 },
    Bat: { prefabPath: 'EnemyFabs/Bat', maxHp: 70, speed: 1.9, reward: 10, castleDamage: 1, aimHeight: 0.8 },
    Slime: { prefabPath: 'EnemyFabs/Slime', maxHp: 160, speed: 0.8, reward: 15, castleDamage: 1, aimHeight: 0.4 },
    Golem: { prefabPath: 'EnemyFabs/Golem', maxHp: 450, speed: 0.65, reward: 35, castleDamage: 3, aimHeight: 0.9 },
    StoneGolemBoss: {
        prefabPath: 'EnemyFabs/Golem',
        displayName: '石头人 · 裂山巨像',
        maxHp: 5200,
        speed: 0.42,
        reward: 220,
        castleDamage: 10,
        aimHeight: 1.35,
        isBoss: true,
        armor: 12,
        slowResist: 0.5,
        hpOverride: 5200,
        bossScale: 1.6,
    },
};

/** 石头人 Boss 的三阶段参数。 */
export const BOSS_CONFIG = {
    /** 血量降到该比例进入裂石召唤阶段。 */
    phaseTwoHpRatio: 0.7,
    /** 血量降到该比例进入崩山加速阶段。 */
    phaseThreeHpRatio: 0.4,
    /** 裂石阶段每多久召唤一次。 */
    summonInterval: 4,
    /** 每次召唤的 Goblin 数量。 */
    summonCount: 2,
    /** 场上同时存在的召唤物上限，避免无限滚雪球。 */
    maxSummons: 8,
    /** 召唤物使用的怪物类型。 */
    summonEnemyType: 'Goblin' as EnemyType,
    /** 崩山阶段的移速倍率。 */
    finalPhaseSpeedMultiplier: 1.6,
} as const;

/** 按波次血量倍率计算击杀奖励：对数缩放，避免高波次金币失控。 */
export function getWaveReward(baseReward: number, hpMultiplier: number): number {
    return Math.round(baseReward * (1 + 0.35 * Math.log(Math.max(1, hpMultiplier))));
}

// ===================== 防御塔数值 =====================
export const TOWER_NAMES: Record<TowerType, string> = {
    Archer: '弓箭手塔',
    Cannon: '加农炮塔',
    Mage: '法师塔',
    Frost: '冰霜塔',
};

export const TOWER_CONFIGS: Record<TowerType, TowerConfig> = {
    Archer: {
        prefabPath: 'TowerFabs/ArcherTowerL1',
        projectilePath: 'TowerFabs/Arrow',
        cost: 70,
        damage: 25,
        range: 5.5,
        attackInterval: 0.65,
        projectileSpeed: 18,
        projectileMode: 'single',
        chargeDuration: 0,
        splashRadius: 0,
        muzzleHeight: 1.25,
        idleAnimation: 'Idle',
        attackAnimation: 'Attack',
        upgrades: [
            {
                prefabPath: 'TowerFabs/ArcherTowerL2',
                cost: 50,
                damageMultiplier: 1.6,
                rangeMultiplier: 1.1,
                attackIntervalMultiplier: 0.9,
                muzzleHeight: 1.4,
            },
            {
                prefabPath: 'TowerFabs/ArcherTowerL3',
                cost: 90,
                damageMultiplier: 1.7,
                rangeMultiplier: 1.1,
                attackIntervalMultiplier: 0.9,
                muzzleHeight: 1.55,
            },
        ],
    },
    Cannon: {
        prefabPath: 'TowerFabs/CannonTowerL1',
        projectilePath: 'TowerFabs/Bomb',
        cost: 100,
        damage: 55,
        range: 4.8,
        attackInterval: 1.5,
        projectileSpeed: 9,
        projectileMode: 'splash',
        chargeDuration: 0,
        splashRadius: 1.8,
        muzzleHeight: 1.35,
        idleAnimation: '',
        attackAnimation: 'Fire',
        upgrades: [
            {
                prefabPath: 'TowerFabs/CannonTowerL2',
                cost: 70,
                damageMultiplier: 1.6,
                rangeMultiplier: 1.1,
                attackIntervalMultiplier: 0.9,
                muzzleHeight: 1.5,
            },
            {
                prefabPath: 'TowerFabs/CannonTowerL3',
                cost: 120,
                damageMultiplier: 1.7,
                rangeMultiplier: 1.1,
                attackIntervalMultiplier: 0.9,
                muzzleHeight: 1.65,
            },
        ],
    },
    Mage: {
        prefabPath: 'TowerFabs/MageTowerL1',
        projectilePath: 'TowerFabs/MagicOrb',
        cost: 120,
        damage: 42,
        range: 6.2,
        attackInterval: 1.1,
        projectileSpeed: 14,
        projectileMode: 'single',
        chargeDuration: 0,
        splashRadius: 0,
        ignoreArmor: true,
        muzzleHeight: 1.5,
        idleAnimation: 'Idle',
        attackAnimation: 'Attack',
        upgrades: [
            {
                prefabPath: 'TowerFabs/MageTowerL2',
                cost: 90,
                damageMultiplier: 1.6,
                rangeMultiplier: 1.08,
                attackIntervalMultiplier: 0.92,
                muzzleHeight: 1.65,
            },
            {
                prefabPath: 'TowerFabs/MageTowerL3',
                cost: 150,
                damageMultiplier: 1.7,
                rangeMultiplier: 1.08,
                attackIntervalMultiplier: 0.92,
                muzzleHeight: 1.8,
            },
        ],
    },
    Frost: {
        prefabPath: 'TowerFabs/FrostTowerL1',
        projectilePath: 'TowerFabs/IceShard',
        cost: 110,
        damage: 42,
        range: 5,
        attackInterval: 1.3,
        projectileSpeed: 10,
        projectileMode: 'straightSplash',
        chargeDuration: 0.45,
        splashRadius: 1.4,
        slowFactor: 0.65,
        slowDuration: 1.2,
        muzzleHeight: 1.45,
        idleAnimation: 'Idle',
        attackAnimation: 'Attack',
        upgrades: [
            {
                prefabPath: 'TowerFabs/FrostTowerL2',
                cost: 80,
                damageMultiplier: 1.55,
                rangeMultiplier: 1.1,
                attackIntervalMultiplier: 0.92,
                muzzleHeight: 1.6,
            },
            {
                prefabPath: 'TowerFabs/FrostTowerL3',
                cost: 140,
                damageMultiplier: 1.65,
                rangeMultiplier: 1.1,
                attackIntervalMultiplier: 0.92,
                muzzleHeight: 1.75,
            },
        ],
    },
};

/** 取指定等级的完整塔配置（攻击力、射程、攻速与预制体随等级变化）。 */
export function getTowerLevelConfig(towerType: TowerType, level: number): TowerConfig {
    const base = TOWER_CONFIGS[towerType];
    const targetLevel = Math.min(TOWER_MAX_LEVEL, Math.max(TOWER_MIN_LEVEL, Math.floor(level)));
    let config: TowerConfig = { ...base };

    for (let currentLevel = TOWER_MIN_LEVEL; currentLevel < targetLevel; currentLevel += 1) {
        const step = base.upgrades[currentLevel - TOWER_MIN_LEVEL];
        if (!step) {
            break;
        }
        config = {
            ...config,
            prefabPath: step.prefabPath,
            damage: Math.round(config.damage * step.damageMultiplier),
            range: Math.round(config.range * step.rangeMultiplier * 100) / 100,
            attackInterval: Math.round(config.attackInterval * step.attackIntervalMultiplier * 100) / 100,
            muzzleHeight: step.muzzleHeight,
        };
    }
    return config;
}

/** 当前等级的升级费用；满级返回 0。 */
export function getTowerUpgradeCost(towerType: TowerType, level: number): number {
    return TOWER_CONFIGS[towerType].upgrades[level - TOWER_MIN_LEVEL]?.cost ?? 0;
}

/** 当前等级累计投入的金币（建造费 + 已支付升级费）。 */
export function getTowerTotalCost(towerType: TowerType, level: number): number {
    let total = TOWER_CONFIGS[towerType].cost;
    for (let currentLevel = TOWER_MIN_LEVEL; currentLevel < level; currentLevel += 1) {
        total += getTowerUpgradeCost(towerType, currentLevel);
    }
    return total;
}

/** 回收返还的金币。 */
export function getTowerRefund(towerType: TowerType, level: number): number {
    return Math.floor(getTowerTotalCost(towerType, level) * TOWER_SELL_REFUND_RATIO);
}

// ===================== 波次编排 =====================
// 六波心流节拍：首波轻、前五波按倍数增阻，第六波以石头人 Boss 收尾。
export const WAVE_CONFIGS: WaveConfig[] = [
    {
        hpMultiplier: 1,
        batchInterval: 4.5,
        batches: [
            { enemyType: 'Goblin', count: 4 },
            { enemyType: 'Goblin', count: 6 },
            { enemyType: 'Skeleton', count: 3 },
        ],
    },
    {
        hpMultiplier: 1.17,
        batchInterval: 4.5,
        batches: [
            { enemyType: 'Goblin', count: 6 },
            { enemyType: 'Skeleton', count: 8 },
            { enemyType: 'Wolf', count: 6 },
            { enemyType: 'Goblin', count: 8 },
        ],
    },
    {
        hpMultiplier: 1.37,
        batchInterval: 4.2,
        batches: [
            { enemyType: 'Wolf', count: 8 },
            { enemyType: 'Skeleton', count: 10 },
            { enemyType: 'Orc', count: 6 },
            { enemyType: 'Slime', count: 8 },
        ],
    },
    {
        hpMultiplier: 1.6,
        batchInterval: 4,
        batches: [
            { enemyType: 'Bat', count: 10 },
            { enemyType: 'Slime', count: 10 },
            { enemyType: 'Orc', count: 10 },
            { enemyType: 'Golem', count: 4 },
        ],
    },
    {
        hpMultiplier: 1.87,
        batchInterval: 3.8,
        batches: [
            { enemyType: 'Wolf', count: 12 },
            { enemyType: 'Orc', count: 12 },
            { enemyType: 'Bat', count: 12 },
            { enemyType: 'Golem', count: 6 },
            { enemyType: 'Skeleton', count: 12 },
        ],
    },
    {
        hpMultiplier: 2.19,
        batchInterval: 4.5,
        batches: [
            { enemyType: 'Golem', count: 4 },
            { enemyType: 'Orc', count: 10 },
            { enemyType: 'StoneGolemBoss', count: 1 },
        ],
    },
];
