/**
 * 关卡会话状态机。
 *
 * 原先 ready / isGameOver / isCompleted 三个布尔散落在 GameManager，
 * 现在收敛为唯一状态，避免非法组合（例如同时失败和通关）。
 */
export enum GameSessionPhase {
    /** 资源加载中，尚未接收玩法输入。 */
    Loading = 'loading',
    /** 正常游玩。 */
    Playing = 'playing',
    /** 城堡耐久耗尽。 */
    GameOver = 'gameOver',
    /** 全部波次完成。 */
    Completed = 'completed',
}

export class GameSessionState {
    private phase: GameSessionPhase = GameSessionPhase.Loading;

    public get current(): GameSessionPhase {
        return this.phase;
    }

    public get isReady(): boolean {
        return this.phase === GameSessionPhase.Playing;
    }

    public get isGameOver(): boolean {
        return this.phase === GameSessionPhase.GameOver;
    }

    public get isCompleted(): boolean {
        return this.phase === GameSessionPhase.Completed;
    }

    /** 是否处于禁止塔与敌人行动的终局状态。 */
    public get isEnded(): boolean {
        return this.isGameOver || this.isCompleted;
    }

    public markReady(): void {
        if (this.phase === GameSessionPhase.Loading) {
            this.phase = GameSessionPhase.Playing;
        }
    }

    public markGameOver(): void {
        if (!this.isCompleted) {
            this.phase = GameSessionPhase.GameOver;
        }
    }

    public markCompleted(): void {
        if (!this.isGameOver) {
            this.phase = GameSessionPhase.Completed;
        }
    }
}
