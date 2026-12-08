import { Button, instantiate, Label, Node, Prefab } from 'cc';
import { TOWER_CONFIGS, TOWER_NAMES } from '../GameConfig';
import type { TowerType } from '../GameConfig';

/** 动态生成的建塔 item 缓存。 */
interface ChooseItem {
    rootNode: Node;
    okButton: Button;
    nameLabel: Label;
    costLabel: Label;
    rangeLabel: Label;
    atkLabel: Label;
}

/**
 * 选塔面板视图层。
 *
 * 负责节点查找、item 实例化、按钮绑定和文案刷新；
 * 通过 onBuild 回调把玩家选择交给上层编排，不直接建造塔。
 */
export class TowerChoosePanelView {
    private prefab: Prefab | null = null;
    private readonly chooseItems = new Map<TowerType, ChooseItem>();

    public constructor(
        private readonly panel: Node | null,
        private readonly layout: Node | null,
        private readonly closeBtn: Button | null,
        private readonly tipLabel: Label | null,
        private readonly onBuild: (towerType: TowerType) => void,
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
        if (this.tipLabel) {
            this.tipLabel.string = '选择要建造的塔';
        }
    }

    /** AssetLibrary 异步加载完成后注入。 */
    public setPrefab(prefab: Prefab): void {
        this.prefab = prefab;
    }

    public open(coins: number, canBuildSpot: boolean): void {
        if (!this.panel) {
            return;
        }
        this.spawnItems();
        this.panel.active = true;
        this.refresh(coins, canBuildSpot);
    }

    public close(): void {
        this.despawnItems();
        if (this.panel) {
            this.panel.active = false;
        }
    }

    /** 根据金币与基座状态刷新按钮可点击性。 */
    public refresh(coins: number, canBuildSpot: boolean): void {
        for (const [towerType, item] of this.chooseItems) {
            item.okButton.interactable = canBuildSpot && coins >= TOWER_CONFIGS[towerType].cost;
        }
    }

    private spawnItems(): void {
        if (!this.prefab || !this.layout) {
            return;
        }

        this.despawnItems();

        const towerTypes = Object.keys(TOWER_CONFIGS) as TowerType[];
        for (const towerType of towerTypes) {
            const config = TOWER_CONFIGS[towerType];
            const itemNode = instantiate(this.prefab);
            itemNode.parent = this.layout;

            const okButton = itemNode.getChildByName('btnOK')!.getComponent(Button)!;
            okButton.node.on(Button.EventType.CLICK, () => this.onBuild(towerType), this);

            this.chooseItems.set(towerType, {
                rootNode: itemNode,
                okButton,
                nameLabel: itemNode.getChildByName('txtTowerName')!.getComponent(Label)!,
                costLabel: itemNode.getChildByName('txtCost')!.getComponent(Label)!,
                rangeLabel: itemNode.getChildByName('txtRange')!.getComponent(Label)!,
                atkLabel: itemNode.getChildByName('txtAtk')!.getComponent(Label)!,
            });

            const item = this.chooseItems.get(towerType)!;
            item.nameLabel.string = TOWER_NAMES[towerType];
            item.costLabel.string = `费用 ${config.cost}`;
            item.rangeLabel.string = `射程 ${config.range}`;
            item.atkLabel.string = `攻击 ${config.damage}`;
        }
    }

    private despawnItems(): void {
        for (const item of this.chooseItems.values()) {
            item.okButton.node.off(Button.EventType.CLICK);
            item.rootNode.destroy();
        }
        this.chooseItems.clear();
    }
}
