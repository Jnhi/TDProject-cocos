/**
 * UI / 场景节点路径集中配置。
 *
 * GameManager 只通过 View 访问 UI，因此这里的路径变动不会扩散到玩法逻辑。
 * 字符串必须与场景层级严格一致。
 */
export const UI_PATHS = {
    // 顶部 HUD
    uiCamera: 'UICanvas/Camera',
    coinLabel: 'UICanvas/TopPanel/Layout/txtCoin',
    hpLabel: 'UICanvas/TopPanel/Layout-001/txtHp',
    waveLabel: 'UICanvas/TopPanel/Layout-002/txtWave',
    // 底部控制按钮
    fastButton: 'UICanvas/btnFast',
    fastLabel: 'UICanvas/btnFast/Label',
    // 信息弹窗
    messagePanel: 'UICanvas/UIMessage',
    messageLabel: 'UICanvas/UIMessage/txtMessage',
    messageOkBtn: 'UICanvas/UIMessage/btnOK',
    messageCloseBtn: 'UICanvas/UIMessage/btnClose',
    // 选塔面板
    chooseTowerPanel: 'UICanvas/UIChooseTower',
    chooseLayout: 'UICanvas/UIChooseTower/ChooseLayout',
    chooseCloseBtn: 'UICanvas/UIChooseTower/btnClose',
    chooseTipLabel: 'UICanvas/UIChooseTower/txtTip',
    // 塔详情面板
    towerDetailPanel: 'UICanvas/UITowerDetail',
    towerDetailCloseBtn: 'UICanvas/UITowerDetail/btnClose',
    towerDetailTipLabel: 'UICanvas/UITowerDetail/txtTip',
    towerUpgradeBtn: 'UICanvas/UITowerDetail/UpPanel/btnUpLv',
    towerUpgradeCostLabel: 'UICanvas/UITowerDetail/UpPanel/txtCost',
    towerUpgradeAtkLabel: 'UICanvas/UITowerDetail/UpPanel/txtAtk',
    towerUpgradeRangeLabel: 'UICanvas/UITowerDetail/UpPanel/txtRange',
    towerUpgradeLvLabel: 'UICanvas/UITowerDetail/UpPanel/txtLv',
    towerRecycleBtn: 'UICanvas/UITowerDetail/RecyclePanel/btnRecycle',
    towerRecycleCoinLabel: 'UICanvas/UITowerDetail/RecyclePanel/txtCoin',
    towerRecycleLvLabel: 'UICanvas/UITowerDetail/RecyclePanel/txtLv',
} as const;

/** 场景节点路径。 */
export const SCENE_PATHS = {
    gameCamera: 'Main Camera',
    gameplayRoot: 'Node',
    towerRoot: 'Node/Tower',
} as const;
