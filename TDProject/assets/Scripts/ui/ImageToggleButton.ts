import { _decorator, Component, director, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { EDITOR } from 'cc/env';

const { ccclass, executeInEditMode, property, requireComponent } = _decorator;

/** 状态变化事件名，参数是当前是否为 on 状态。 */
export const IMAGE_TOGGLE_STATE_CHANGE = 'image-toggle-state-change';

/**
 * 双态图片按钮（Image Toggle Button）。
 *
 * 直接挂在空节点上即可：组件会确保节点有 UITransform 和 Sprite。
 * Inspector 中拖入两张 SpriteFrame，并设置 initialState 作为初始状态：
 * - false 显示 offSpriteFrame；
 * - true 显示 onSpriteFrame。
 * 点击节点时两态互斥切换，并派发 state-change 事件。
 * pauseDirectorOnToggle 勾选后，切到 on 会 director.pause()，切回 off 会 director.resume()。
 * 编辑器态会同步 initialState 与两张图，改 Inspector 时场景里的图片立即变化。
 * fitToSpriteFrame 默认关闭，保留编辑器里手动设置的节点大小；开启后才按图片尺寸自适应。
 */
@ccclass('ImageToggleButton')
@executeInEditMode(true)
@requireComponent(Sprite)
export class ImageToggleButton extends Component {
    @property(SpriteFrame)
    private offSpriteFrame: SpriteFrame | null = null;

    @property(SpriteFrame)
    private onSpriteFrame: SpriteFrame | null = null;

    @property
    private initialState = false;

    @property
    private pauseDirectorOnToggle = false;

    @property
    private fitToSpriteFrame = false;

    private _isOn = false;
    private directorPausedBySelf = false;

    public get isOn(): boolean {
        return this._isOn;
    }

    /** 只在编辑场景里同步 Inspector；Game View 预览和正式运行都不参与。 */
    private get isEditorScene(): boolean {
        const preview = (globalThis as { isPreviewProcess?: boolean }).isPreviewProcess === true;
        return EDITOR && !preview;
    }

    protected onLoad(): void {
        this.ensureRenderComponents();
        this._isOn = this.initialState;
        this.applyFrame();
        this.node.on(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
    }

    /** 编辑器态：Inspector 改 initialState 或拖拽图片时立即同步场景显示。 */
    protected update(): void {
        if (!this.isEditorScene) {
            return;
        }
        const sprite = this.getComponent(Sprite);
        if (!sprite) {
            return;
        }
        const desiredSizeMode = this.fitToSpriteFrame ? Sprite.SizeMode.TRIMMED : Sprite.SizeMode.CUSTOM;
        if (sprite.sizeMode !== desiredSizeMode) {
            sprite.sizeMode = desiredSizeMode;
        }
        const targetFrame = this.initialState ? this.onSpriteFrame : this.offSpriteFrame;
        if (this._isOn !== this.initialState || (targetFrame && sprite.spriteFrame !== targetFrame)) {
            this._isOn = this.initialState;
            if (targetFrame) {
                sprite.spriteFrame = targetFrame;
            }
        }
    }

    protected onDestroy(): void {
        this.node.off(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
        if (this.directorPausedBySelf) {
            director.resume();
            this.directorPausedBySelf = false;
        }
    }

    /** 供外部代码切换状态。 */
    public setState(on: boolean): void {
        if (this._isOn === on) {
            this.applyFrame();
            return;
        }
        this._isOn = on;
        this.applyFrame();
        if (!this.isEditorScene) {
            this.applyDirectorState();
        }
        this.node.emit(IMAGE_TOGGLE_STATE_CHANGE, this._isOn);
    }

    private handleTouchEnd(): void {
        this.setState(!this._isOn);
    }

    private applyDirectorState(): void {
        if (!this.pauseDirectorOnToggle) {
            return;
        }
        if (this._isOn) {
            director.pause();
            this.directorPausedBySelf = true;
        } else if (this.directorPausedBySelf) {
            director.resume();
            this.directorPausedBySelf = false;
        }
    }

    private applyFrame(): void {
        const sprite = this.getComponent(Sprite);
        if (!sprite) {
            return;
        }
        const frame = this._isOn ? this.onSpriteFrame : this.offSpriteFrame;
        if (frame) {
            sprite.spriteFrame = frame;
        }
    }

    private ensureRenderComponents(): void {
        if (!this.node.getComponent(UITransform)) {
            this.node.addComponent(UITransform);
        }
        let sprite = this.getComponent(Sprite);
        if (!sprite) {
            sprite = this.node.addComponent(Sprite);
        }
        sprite.sizeMode = this.fitToSpriteFrame ? Sprite.SizeMode.TRIMMED : Sprite.SizeMode.CUSTOM;
    }
}
