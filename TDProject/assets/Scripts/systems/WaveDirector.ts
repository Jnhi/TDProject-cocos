import { FIRST_WAVE_DELAY, NEXT_WAVE_DELAY, WAVE_CONFIGS } from '../GameConfig';

/**
 * 波次调度回调。
 * WaveDirector 只决定“什么时候刷哪一批”，真正的生成与 UI 刷新由外部实现。
 */
export interface WaveDirectorCallbacks {
    /** 新一波开始（用于刷新波次 HUD）。 */
    onWaveStarted(waveIndex: number): void;
    /** 请求生成指定批次，具体阵型和位置由调用方决定。 */
    onBatchRequested(waveIndex: number, batchIndex: number): void;
    /** 所有波次完成（通关）。 */
    onAllWavesCompleted(): void;
}

/**
 * 波次调度器（系统层）。
 *
 * 状态机流程：
 * 首波准备倒计时 → 按 batchInterval 逐批请求刷怪
 * → 等场上怪物清空 → 波间准备倒计时 → 下一波
 * → …… → 最后一波清空后通关。
 */
export class WaveDirector {
    private waveIndex = 0;
    private batchIndex = 0;
    private batchTimer = 0;
    private firstWaveCountdown = FIRST_WAVE_DELAY;
    private nextWaveCountdown = 0;
    private waveRunning = false;
    private completed = false;

    public constructor(private readonly callbacks: WaveDirectorCallbacks) {}

    /** 当前波次下标（从 0 开始），供 HUD 显示。 */
    public get currentWaveIndex(): number {
        return this.waveIndex;
    }

    /** 是否已通关。 */
    public get isCompleted(): boolean {
        return this.completed;
    }

    /**
     * 每帧推进波次状态机。
     *
     * @param deltaTime        帧间隔
     * @param activeEnemyCount 当前场上存活怪物数量
     */
    public update(deltaTime: number, activeEnemyCount: number): void {
        if (this.completed) {
            return;
        }

        // 1. 首波开始前的准备时间。
        if (this.firstWaveCountdown > 0) {
            this.firstWaveCountdown -= deltaTime;
            if (this.firstWaveCountdown <= 0) {
                this.startWave(0);
            }
            return;
        }

        // 2. 两波之间的准备时间。
        if (this.nextWaveCountdown > 0) {
            this.nextWaveCountdown -= deltaTime;
            if (this.nextWaveCountdown <= 0) {
                this.startWave(this.waveIndex + 1);
            }
            return;
        }

        if (!this.waveRunning) {
            return;
        }

        // 3. 当前波还有未生成的批次，按间隔继续刷。
        const wave = WAVE_CONFIGS[this.waveIndex];
        if (this.batchIndex < wave.batches.length) {
            this.batchTimer -= deltaTime;
            if (this.batchTimer <= 0) {
                this.spawnBatch();
            }
            return;
        }

        // 4. 批次刷完，等场上清空后进入下一波或判定通关。
        if (activeEnemyCount === 0) {
            this.waveRunning = false;
            if (this.waveIndex >= WAVE_CONFIGS.length - 1) {
                this.completed = true;
                this.callbacks.onAllWavesCompleted();
            } else {
                this.nextWaveCountdown = NEXT_WAVE_DELAY;
            }
        }
    }

    /** 开始指定波次：立刻刷出第一批。 */
    private startWave(waveIndex: number): void {
        this.waveIndex = waveIndex;
        this.batchIndex = 0;
        this.waveRunning = true;
        this.callbacks.onWaveStarted(waveIndex);
        this.spawnBatch();
    }

    /** 请求生成当前批次，并重置批次间隔计时。 */
    private spawnBatch(): void {
        this.callbacks.onBatchRequested(this.waveIndex, this.batchIndex);
        this.batchIndex += 1;
        this.batchTimer = WAVE_CONFIGS[this.waveIndex].batchInterval;
    }
}
