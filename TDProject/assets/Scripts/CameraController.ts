import {
    _decorator,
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

@ccclass('CameraController')
export class CameraController extends Component {
    private uiCanvas: Node | null = null;
    private readonly initialForward = new Vec3();
    private readonly focusPoint = new Vec3();
    private readonly cameraPosition = new Vec3();
    private readonly panRight = new Vec3();
    private readonly panForward = new Vec3();
    private readonly dragDelta = new Vec2();
    private readonly touchPositions = new Map<number, Vec2>();
    private currentDistance = CAMERA_CONFIG.maxDistance;
    private targetDistance = CAMERA_CONFIG.maxDistance;
    private previousPinchDistance = 0;
    private pinching = false;
    private touchGesture = false;
    private touchMovement = 0;
    private blockGameplayClickUntil = 0;

    protected onLoad(): void {
        this.uiCanvas = find('UICanvas');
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
        const blend = 1 - Math.exp(-CAMERA_CONFIG.zoomSmoothness * deltaTime);
        this.currentDistance += (this.targetDistance - this.currentDistance) * blend;
        if (Math.abs(this.targetDistance - this.currentDistance) < 0.001) {
            this.currentDistance = this.targetDistance;
        }
        this.updateCameraTransform();
    }

    public shouldBlockGameplayInput(): boolean {
        return this.pinching
            || (this.touchPositions.size > 0 && this.touchGesture)
            || Date.now() < this.blockGameplayClickUntil;
    }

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

        if (this.touchPositions.size === 0) {
            this.touchGesture = false;
            this.touchMovement = 0;
        }
        this.touchPositions.set(touchId, location);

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

        // 双指距离增大为放大，减小为缩小。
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

    private zoomBy(amount: number): void {
        this.targetDistance = Math.min(
            CAMERA_CONFIG.maxDistance,
            Math.max(CAMERA_CONFIG.minDistance, this.targetDistance + amount),
        );
    }

    private canDrag(): boolean {
        return this.targetDistance < CAMERA_CONFIG.maxDistance - 0.001;
    }

    private panBy(screenDelta: Vec2): void {
        if (!this.canDrag()) {
            return;
        }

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

    private clampFocusPoint(): void {
        const bounds = CAMERA_CONFIG.dragBounds;
        this.focusPoint.x = Math.min(bounds.maxX, Math.max(bounds.minX, this.focusPoint.x));
        this.focusPoint.z = Math.min(bounds.maxZ, Math.max(bounds.minZ, this.focusPoint.z));
    }

    private updateCameraTransform(): void {
        Vec3.scaleAndAdd(this.cameraPosition, this.focusPoint, this.initialForward, -this.currentDistance);
        this.node.setWorldPosition(this.cameraPosition);
    }

    private getPinchDistance(): number {
        const points = Array.from(this.touchPositions.values());
        return points.length >= 2 ? Vec2.distance(points[0], points[1]) : 0;
    }

    private isPointerOverUi(location: Vec2): boolean {
        if (!this.uiCanvas) {
            return false;
        }
        return this.uiCanvas.getComponentsInChildren(UITransform).some((transform) => (
            transform.node !== this.uiCanvas
            && transform.node.activeInHierarchy
            && transform.hitTest(location)
        ));
    }
}
