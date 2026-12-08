import { Button, Camera, find, Label, Vec3 } from 'cc';
import { UI_PATHS } from '../ui/UiPaths';

/**
 * HUD 视图层：只负责把游戏状态写到顶部 UI。
 *
 * 同时提供金币图标的世界坐标查询，供金币飞行动效使用，
 * 避免玩法层直接 find UI 节点。
 */
export class HudView {
    private readonly uiCamera: Camera | null;

    public constructor(
        private readonly coinLabel: Label | null,
        private readonly hpLabel: Label | null,
        private readonly waveLabel: Label | null,
        private readonly fastButton: Button | null,
        private readonly fastLabel: Label | null,
    ) {
        this.uiCamera = find(UI_PATHS.uiCamera)?.getComponent(Camera) || null;
    }

    /** 绑定快进按钮并把文案同步到初始状态。 */
    public initializeControls(onSpeedChanged: () => void): void {
        this.fastButton?.node.on(Button.EventType.CLICK, onSpeedChanged, this);
        this.setSpeed(1);
    }

    public setSpeed(speed: number): void {
        if (this.fastLabel) {
            this.fastLabel.string = `x${speed}`;
        }
    }

    public setCoins(coins: number): void {
        if (this.coinLabel) {
            this.coinLabel.string = String(coins);
        }
    }

    public setCastleHp(hp: number): void {
        if (this.hpLabel) {
            this.hpLabel.string = String(hp);
        }
    }

    public setWave(text: string): void {
        if (this.waveLabel) {
            this.waveLabel.string = text;
        }
    }

    public getCoinWorldPosition(): Vec3 | null {
        return this.coinLabel ? this.coinLabel.node.worldPosition.clone() : null;
    }

    public getUiCamera(): Camera | null {
        return this.uiCamera;
    }
}
