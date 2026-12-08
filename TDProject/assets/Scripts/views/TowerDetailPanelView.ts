import { Button, Label, Node } from 'cc';

/** 详情面板需要展示的纯数据，由上层从规则层计算后传入。 */
export interface TowerDetailViewData {
    towerName: string;
    level: number;
    maxLevel: number;
    currentDamage: number;
    nextDamage: number | null;
    currentRange: number;
    nextRange: number | null;
    upgradeCost: number;
    canUpgrade: boolean;
    refund: number;
}

/**
 * 塔详情视图层。
 *
 * 只做“数据 → 文案/按钮状态”的映射，并通过回调上报玩家操作。
 */
export class TowerDetailPanelView {
    public constructor(
        private readonly panel: Node | null,
        private readonly closeBtn: Button | null,
        private readonly tipLabel: Label | null,
        private readonly upgradeBtn: Button | null,
        private readonly costLabel: Label | null,
        private readonly atkLabel: Label | null,
        private readonly rangeLabel: Label | null,
        private readonly lvLabel: Label | null,
        private readonly recycleBtn: Button | null,
        private readonly recycleCoinLabel: Label | null,
        private readonly recycleLvLabel: Label | null,
        private readonly onUpgrade: () => void,
        private readonly onRecycle: () => void,
    ) {}

    public get isOpen(): boolean {
        return !!this.panel?.active;
    }

    /** 绑定静态按钮并默认隐藏面板。 */
    public initialize(): void {
        if (this.panel) {
            this.panel.active = false;
        }
        this.closeBtn?.node.on(Button.EventType.CLICK, this.close, this);
        this.upgradeBtn?.node.on(Button.EventType.CLICK, this.onUpgrade, this);
        this.recycleBtn?.node.on(Button.EventType.CLICK, this.onRecycle, this);
    }

    public open(data: TowerDetailViewData): void {
        if (!this.panel) {
            return;
        }
        this.panel.active = true;
        this.refresh(data);
    }

    public close(): void {
        if (this.panel) {
            this.panel.active = false;
        }
    }

    public refresh(data: TowerDetailViewData): void {
        const isMaxLevel = data.level >= data.maxLevel;

        if (this.tipLabel) {
            this.tipLabel.string = `${data.towerName}详情`;
        }
        if (this.lvLabel) {
            this.lvLabel.string = isMaxLevel
                ? `${data.towerName}：Lv${data.level}（满级）`
                : `${data.towerName}：Lv${data.level}->Lv${data.level + 1}`;
        }
        if (this.costLabel) {
            this.costLabel.string = isMaxLevel ? '已满级' : `花费 ${data.upgradeCost}`;
        }
        if (this.atkLabel) {
            this.atkLabel.string = data.nextDamage === null
                ? `攻击力 ${data.currentDamage}`
                : `攻击力 ${data.currentDamage}->${data.nextDamage}`;
        }
        if (this.rangeLabel) {
            this.rangeLabel.string = data.nextRange === null
                ? `范围 ${data.currentRange}`
                : `范围 ${data.currentRange}->${data.nextRange}`;
        }
        // 升级按钮始终保持可点：满级、金币不足等情况由上层弹窗说明原因。
        if (this.upgradeBtn) {
            this.upgradeBtn.interactable = true;
        }

        if (this.recycleLvLabel) {
            this.recycleLvLabel.string = `${data.towerName}：Lv${data.level}`;
        }
        if (this.recycleCoinLabel) {
            this.recycleCoinLabel.string = `获得 ${data.refund}`;
        }
    }
}
