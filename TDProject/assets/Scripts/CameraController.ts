import {
    _decorator,
    Camera,
    Component,
    EventMouse,
    EventTouch,
    find,
    input,
    Input,
    Node,
    UITransform,
    Vec2,
    Vec3,
} from 'cc';
import { CAMERA_CONFIG } from './GameConfig';

const { ccclass } = _decorator;
const PIXEL_OVERLAY_NODE = 'PixelStyleOverlay';

/**
 * 相机控制器（视图层）。
 *
 * 交互约定：
 * - 鼠标滚轮 / 双指捏合：缩放；
 * - 放大后单指拖拽：平移视角（最远视角下不拖拽，避免画面跑出地图）；
 * - 触摸 UI 时不响应相机操作；
 * - 发生拖拽或捏合后，短时间内屏蔽建塔点击，防止误操作。
 *
 * 同时兼容透视相机和正交相机：正交相机通过修改 orthoHeight 实现缩放。
 */
@ccclass('CameraController')
export class CameraController extends Component {
    private uiCanvas: Node | null = null;
    private camera: Camera | null = null;
    /** 正交相机的初始视野高度，作为最远视角基准。 */
    private baseOrthoHeight = 0;
    private isOrthographic = false;

    private readonly initialForward = new Vec3();
    private readonly focusPoint = new Vec3();
    private readonly cameraPosition = new Vec3();
    private readonly panRight = new Vec3();
    private readonly panForward = new Vec3();
    private readonly dragDelta = new Vec2();

    /** 当前按下的触摸点，key 为触摸 ID。 */
    private readonly touchPositions = new Map<number, Vec2>();
    private currentDistance = CAMERA_CONFIG.maxDistance;
    private targetDistance = CAMERA_CONFIG.maxDistance;
    private previousPinchDistance = 0;
    private pinching = false;
    /** 本次触摸序列是否已经产生过拖拽 / 捏合。 */
    private touchGesture = false;
    private touchMovement = 0;
    /** 该时间点之前屏蔽玩法点击（建塔）。 */
    private blockGameplayClickUntil = 0;

    protected onLoad(): void {
        this.uiCanvas = find('UICanvas');
        this.camera = this.getComponent(Camera);

        // 正交相机以初始 orthoHeight 作为最远视角基准，缩放时按距离比例调整。
        this.baseOrthoHeight = this.camera ? this.camera.orthoHeight : 0;
        this.isOrthographic = !!this.camera && this.camera.projection === Camera.ProjectionType.ORTHO;
        this.initialForward.set(this.node.forward).normalize();

        // 以当前相机射线与地面的交点作为缩放中心，保留现有场景构图。
        const position = this.node.worldPosition;
        const groundDistance = (CAMERA_CONFIG.groundHeight - position.y) / this.initialForward.y;
        Vec3.scaleAndAdd(this.focusPoint, position, this.initialForward, groundDistance);
        this.focusPoint.y = CAMERA_CONFIG.groundHeight;
        this.clampFocusPoint();
        this.updateCameraTransform();

        input.on(Input.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
        input.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    protected onDestroy(): void {
        input.off(Input.EventType.MOUSE_WHEEL, this.onMouseWheel, this);
        input.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        input.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    protected update(deltaTime: number): void {
        // 指数插值让缩放更顺滑，且不受帧率影响。
        const blend = 1 - Math.exp(-CAMERA_CONFIG.zoomSmoothness * deltaTime);
        this.currentDistance += (this.targetDistance - this.currentDistance) * blend;
        if (Math.abs(this.targetDistance - this.currentDistance) < 0.001) {
            this.currentDistance = this.targetDistance;
        }
        this.updateCameraTransform();
    }

    /**
     * 玩法层（建塔）是否需要忽略本次点击。
     * 相机正在拖拽 / 捏合，或刚结束手势时返回 true。
     */
    public shouldBlockGameplayInput(): boolean {
        return this.pinching
            || (this.touchPositions.size > 0 && this.touchGesture)
            || Date.now() < this.blockGameplayClickUntil;
    }

    // ===================== 输入事件 =====================

    private onMouseWheel(event: EventMouse): void {
        const scroll = event.getScrollY();
        if (scroll === 0 || this.isPointerOverUi(event.getLocation())) {
            return;
        }
        this.zoomBy(-Math.sign(scroll) * CAMERA_CONFIG.mouseWheelZoomStep);
    }

    private onTouchStart(event: EventTouch): void {
        const touchId = event.getID();
        const location = event.getLocation();
        if (touchId === null || this.isPointerOverUi(location)) {
            return;
        }

        // 新的触摸序列开始时重置手势标记。
        if (this.touchPositions.size === 0) {
            this.touchGesture = false;
            this.touchMovement = 0;
        }
        this.touchPositions.set(touchId, location);

        // 第二根手指按下，进入捏合缩放。
        if (this.touchPositions.size === 2) {
            this.pinching = true;
            this.touchGesture = true;
            this.previousPinchDistance = this.getPinchDistance();
        }
    }

    private onTouchMove(event: EventTouch): void {
        const touchId = event.getID();
        if (touchId === null) {
            return;
        }
        const previousPosition = this.touchPositions.get(touchId);
        if (!previousPosition) {
            return;
        }

        const location = event.getLocation();
        Vec2.subtract(this.dragDelta, location, previousPosition);
        this.touchPositions.set(touchId, location);

        // 双指：根据两指距离变化缩放。
        if (this.touchPositions.size >= 2) {
            const pinchDistance = this.getPinchDistance();
            const pinchDelta = pinchDistance - this.previousPinchDistance;
            if (Math.abs(pinchDelta) > 0.001) {
                this.zoomBy(-pinchDelta * CAMERA_CONFIG.pinchZoomSpeed);
                this.touchGesture = true;
            }
            this.previousPinchDistance = pinchDistance;
            return;
        }

        // 单指：移动超过阈值后才视为拖拽，避免轻点被误判。
        this.touchMovement += this.dragDelta.length();
        if (this.touchMovement < CAMERA_CONFIG.dragThreshold) {
            return;
        }
        this.touchGesture = true;
        this.panBy(this.dragDelta);
    }

    private onTouchEnd(event: EventTouch): void {
        const touchId = event.getID();
        if (touchId === null || !this.touchPositions.has(touchId)) {
            return;
        }
        this.touchPositions.delete(touchId);

        if (this.touchPositions.size >= 2) {
            this.previousPinchDistance = this.getPinchDistance();
        } else {
            this.pinching = false;
            this.previousPinchDistance = 0;
        }

        if (this.touchPositions.size === 0) {
            // 手势结束时短暂屏蔽建塔点击。
            if (this.touchGesture) {
                this.blockGameplayClickUntil = Date.now() + CAMERA_CONFIG.clickSuppressionMs;
            }
            this.touchGesture = false;
            this.touchMovement = 0;
        } else {
            // 双指变单指后直接以剩余手指的新位置继续拖拽，避免视角跳动。
            this.touchMovement = CAMERA_CONFIG.dragThreshold;
        }
    }

    // ===================== 缩放与平移 =====================

    private zoomBy(amount: number): void {
        this.targetDistance = Math.min(
            CAMERA_CONFIG.maxDistance,
            Math.max(CAMERA_CONFIG.minDistance, this.targetDistance + amount),
        );
    }

    /** 只有离开最远视角后才允许拖拽。 */
    private canDrag(): boolean {
        return this.targetDistance < CAMERA_CONFIG.maxDistance - 0.001;
    }

    private panBy(screenDelta: Vec2): void {
        if (!this.canDrag()) {
            return;
        }

        // 把相机的水平朝向拆成屏幕右方向和屏幕前方。
        this.panRight.set(this.node.right);
        this.panRight.y = 0;
        this.panRight.normalize();
        this.panForward.set(this.initialForward);
        this.panForward.y = 0;
        this.panForward.normalize();

        // 鼠标左键和单指共用此逻辑，拖动画面时相机反向平移。
        const scale = CAMERA_CONFIG.dragSpeed * (this.currentDistance / CAMERA_CONFIG.maxDistance);
        const horizontal = -screenDelta.x * scale;
        const vertical = -screenDelta.y * scale;
        this.focusPoint.x += this.panRight.x * horizontal + this.panForward.x * vertical;
        this.focusPoint.z += this.panRight.z * horizontal + this.panForward.z * vertical;
        this.clampFocusPoint();
    }

    /** 限制观察点在地图范围内，防止画面拖出关卡。 */
    private clampFocusPoint(): void {
        const bounds = CAMERA_CONFIG.dragBounds;
        this.focusPoint.x = Math.min(bounds.maxX, Math.max(bounds.minX, this.focusPoint.x));
        this.focusPoint.z = Math.min(bounds.maxZ, Math.max(bounds.minZ, this.focusPoint.z));
    }

    private updateCameraTransform(): void {
        if (this.isOrthographic && this.camera && this.baseOrthoHeight > 0) {
            // 正交投影下相机前后移动不改变画面大小，位置保持在最远基准，只缩放 orthoHeight。
            Vec3.scaleAndAdd(this.cameraPosition, this.focusPoint, this.initialForward, -CAMERA_CONFIG.maxDistance);
            this.camera.orthoHeight = this.baseOrthoHeight * (this.currentDistance / CAMERA_CONFIG.maxDistance);
        } else {
            Vec3.scaleAndAdd(this.cameraPosition, this.focusPoint, this.initialForward, -this.currentDistance);
        }
        this.node.setWorldPosition(this.cameraPosition);
    }

    // ===================== 工具方法 =====================

    private getPinchDistance(): number {
        const points = Array.from(this.touchPositions.values());
        return points.length >= 2 ? Vec2.distance(points[0], points[1]) : 0;
    }

    /** 判断屏幕坐标是否落在任意 UI 节点上。 */
    private isPointerOverUi(location: Vec2): boolean {
        if (!this.uiCanvas) {
            return false;
        }
        return this.uiCanvas.getComponentsInChildren(UITransform).some((transform) => (
            transform.node !== this.uiCanvas
            && transform.node.name !== PIXEL_OVERLAY_NODE
            && transform.node.activeInHierarchy
            && transform.hitTest(location)
        ));
    }
}
