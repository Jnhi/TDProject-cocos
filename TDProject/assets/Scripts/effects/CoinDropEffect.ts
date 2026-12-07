import { _decorator, Component, instantiate, Node, Prefab, Vec3 } from 'cc';
import type { CoinDropConfig } from '../GameConfig';

const { ccclass } = _decorator;

/** 单枚金币的运行时状态。 */
interface CoinPiece {
    node: Node;
    start: Vec3;
    ground: Vec3;
    control: Vec3;
    target: Vec3;
    age: number;
    delay: number;
    dropDuration: number;
    flyDuration: number;
    bounceHeight: number;
    scale: number;
    endScale: number;
    rotationSpeed: Vec3;
}

/** 区间内随机小数。 */
function randomBetween(min: number, max: number): number {
    return min + Math.random() * (max - min);
}

/**
 * 金币掉落特效。
 *
 * 每枚金币分两段运动：
 * 1. 掉落段：从怪物死亡点向上弹起后落到附近地面，持续旋转；
 * 2. 飞UI段：用二次贝塞尔曲线飞向由 GameManager 换算出的 HUD 金币坐标，
 *    途中缩小并加速旋转，到点即销毁。
 *
 * 该组件挂在运行时 CoinDrops 节点上，所有击杀共用同一套实例，
 * 并通过 maxActiveCoins 限制同屏数量，避免后期波次造成大量对象。
 */
@ccclass('CoinDropEffect')
export class CoinDropEffect extends Component {
    private prefab: Prefab | null = null;
    private readonly pieces: CoinPiece[] = [];

    private readonly startPoint = new Vec3();
    private readonly groundPoint = new Vec3();
    private readonly controlPoint = new Vec3();
    private readonly position = new Vec3();
    private readonly rotation = new Vec3();

    /** 同屏最多保留的金币数量。 */
    public maxActiveCoins = 80;

    /** 注入金币预制体（资源加载完成后调用一次）。 */
    public initialize(prefab: Prefab): void {
        this.prefab = prefab;
    }

    /**
     * 播放一次击杀掉落。
     *
     * @param start  怪物死亡世界坐标
     * @param target HUD 金币位置在主相机射线上的世界坐标
     * @param count  本次生成的金币数量
     * @param config 金币特效参数
     */
    public play(start: Vec3, target: Vec3, count: number, config: CoinDropConfig): void {
        if (!this.prefab || !this.node) {
            return;
        }

        const available = this.maxActiveCoins - this.pieces.length;
        const actualCount = Math.min(Math.max(0, count), Math.max(0, available));
        if (actualCount <= 0) {
            return;
        }

        this.maxActiveCoins = config.maxActiveCoins;

        for (let index = 0; index < actualCount; index += 1) {
            const coinNode = instantiate(this.prefab);
            coinNode.parent = this.node;
            coinNode.setWorldPosition(start);

            const angle = Math.random() * Math.PI * 2;
            const radius = randomBetween(0, config.spread);
            const startRadius = radius * 0.35;
            this.startPoint.set(
                start.x + Math.cos(angle) * startRadius,
                start.y + randomBetween(0, 0.3),
                start.z + Math.sin(angle) * startRadius,
            );
            this.groundPoint.set(
                start.x + Math.cos(angle) * radius,
                config.groundHeight + randomBetween(0, 0.1),
                start.z + Math.sin(angle) * radius,
            );
            this.controlPoint.set(
                (this.groundPoint.x + target.x) * 0.5,
                Math.max(this.groundPoint.y, target.y) + config.dropHeight,
                (this.groundPoint.z + target.z) * 0.5,
            );

            const scale = config.startScale * randomBetween(0.9, 1.1);
            coinNode.setScale(scale, scale, scale);
            coinNode.active = index === 0;

            this.pieces.push({
                node: coinNode,
                start: this.startPoint.clone(),
                ground: this.groundPoint.clone(),
                control: this.controlPoint.clone(),
                target: target.clone(),
                age: 0,
                delay: index * config.stagger,
                dropDuration: config.dropDuration * randomBetween(0.85, 1.15),
                flyDuration: config.flyDuration * randomBetween(0.9, 1.1),
                bounceHeight: config.dropHeight * randomBetween(0.7, 1.3),
                scale,
                endScale: config.endScale,
                rotationSpeed: new Vec3(
                    randomBetween(-1, 1) * config.spinSpeed,
                    config.spinSpeed,
                    randomBetween(-1, 1) * config.spinSpeed,
                ),
            });
        }
    }

    protected update(deltaTime: number): void {
        for (let index = this.pieces.length - 1; index >= 0; index -= 1) {
            const piece = this.pieces[index];
            piece.age += deltaTime;

            const localTime = piece.age - piece.delay;
            if (localTime < 0) {
                piece.node.active = false;
                continue;
            }
            piece.node.active = true;

            const totalDuration = piece.dropDuration + piece.flyDuration;
            if (localTime >= totalDuration) {
                piece.node.destroy();
                this.pieces.splice(index, 1);
                continue;
            }

            if (localTime < piece.dropDuration) {
                // 掉落段：水平插值 + 正弦弹起。
                const t = localTime / piece.dropDuration;
                Vec3.lerp(this.position, piece.start, piece.ground, t);
                this.position.y += Math.sin(Math.PI * t) * piece.bounceHeight;
                const scale = piece.scale;
                piece.node.setScale(scale, scale, scale);
            } else {
                // 飞UI段：二次贝塞尔曲线，越接近 HUD 越小。
                const t = (localTime - piece.dropDuration) / piece.flyDuration;
                const u = 1 - t;
                this.position.set(
                    u * u * piece.ground.x + 2 * u * t * piece.control.x + t * t * piece.target.x,
                    u * u * piece.ground.y + 2 * u * t * piece.control.y + t * t * piece.target.y,
                    u * u * piece.ground.z + 2 * u * t * piece.control.z + t * t * piece.target.z,
                );
                const scale = piece.scale + (piece.endScale - piece.scale) * t;
                piece.node.setScale(scale, scale, scale);
            }

            piece.node.setWorldPosition(this.position);
            this.rotation.set(
                piece.rotationSpeed.x * localTime,
                piece.rotationSpeed.y * localTime,
                piece.rotationSpeed.z * localTime,
            );
            piece.node.setRotationFromEuler(this.rotation.x, this.rotation.y, this.rotation.z);
        }
    }

    protected onDestroy(): void {
        for (const piece of this.pieces) {
            if (piece.node && piece.node.isValid) {
                piece.node.destroy();
            }
        }
        this.pieces.length = 0;
    }
}
