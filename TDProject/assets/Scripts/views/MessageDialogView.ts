import { Button, Label, Node } from 'cc';

/**
 * 信息弹窗视图层。
 *
 * 只负责显示一句提示和响应关闭按钮；具体什么时候弹出由上层编排决定。
 */
export class MessageDialogView {
    public constructor(
        private readonly panel: Node | null,
        private readonly messageLabel: Label | null,
        private readonly okButton: Button | null,
        private readonly closeButton: Button | null,
    ) {}

    public get isOpen(): boolean {
        return !!this.panel?.active;
    }

    /** 绑定关闭按钮并默认隐藏弹窗。 */
    public initialize(): void {
        if (this.panel) {
            this.panel.active = false;
        }
        this.okButton?.node.on(Button.EventType.CLICK, this.close, this);
        this.closeButton?.node.on(Button.EventType.CLICK, this.close, this);
    }

    public show(message: string): void {
        if (this.messageLabel) {
            this.messageLabel.string = message;
        }
        if (this.panel) {
            this.panel.active = true;
        }
    }

    public close(): void {
        if (this.panel) {
            this.panel.active = false;
        }
    }
}
