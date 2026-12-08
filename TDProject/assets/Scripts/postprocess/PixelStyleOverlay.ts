import {
    _decorator,
    Color,
    Component,
    Layers,
    Node,
    Rect,
    Size,
    Sprite,
    SpriteFrame,
    Texture2D,
    UITransform,
    Widget,
} from 'cc';

const { ccclass, property } = _decorator;

const OVERLAY_NODE_NAME = 'PixelStyleOverlay';
const TEXTURE_WIDTH = 180;
const TEXTURE_HEIGHT = 320;

const BAYER8: readonly number[][] = [
    [0, 32, 8, 40, 2, 34, 10, 42],
    [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38],
    [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41],
    [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37],
    [63, 31, 55, 23, 61, 29, 53, 21],
];

/**
 * 像素风覆盖层。
 *
 * 用一张低分辨率近邻过滤纹理覆盖战场，叠加 ordered dither、暗角和胶片颗粒。
 * 不读取屏幕纹理，也不依赖引擎内置后效材质，避免与 BuiltinPipelineSettings 冲突。
 */
@ccclass('PixelStyleOverlay')
export class PixelStyleOverlay extends Component {
    @property
    private ditherStrength = 12;

    @property
    private vignetteStrength = 90;

    @property
    private grainStrength = 16;

    @property
    private grainIntervalFrames = 3;

    private overlayNode: Node | null = null;
    private texture: Texture2D | null = null;
    private spriteFrame: SpriteFrame | null = null;

    private readonly pixels = new Uint8Array(TEXTURE_WIDTH * TEXTURE_HEIGHT * 4);
    private readonly basePattern = new Float32Array(TEXTURE_WIDTH * TEXTURE_HEIGHT);
    private frameCounter = 0;
    private grainSeed = 1;

    protected onLoad(): void {
        this.buildBasePattern();
        this.refreshTexture();

        this.texture = new Texture2D('PixelStyleOverlayTexture');
        this.texture.reset({
            width: TEXTURE_WIDTH,
            height: TEXTURE_HEIGHT,
            format: Texture2D.PixelFormat.RGBA8888,
            mipmapLevel: 1,
        });
        this.texture.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
        this.texture.setMipFilter(Texture2D.Filter.NONE);
        this.texture.uploadData(this.pixels);

        this.spriteFrame = new SpriteFrame();
        this.spriteFrame.texture = this.texture;
        this.spriteFrame.rect = new Rect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
        this.spriteFrame.originalSize = new Size(TEXTURE_WIDTH, TEXTURE_HEIGHT);

        const overlay = new Node(OVERLAY_NODE_NAME);
        overlay.layer = Layers.Enum.UI_2D;

        const transform = overlay.addComponent(UITransform);
        transform.setContentSize(TEXTURE_WIDTH, TEXTURE_HEIGHT);

        const widget = overlay.addComponent(Widget);
        widget.isAlignLeft = true;
        widget.isAlignRight = true;
        widget.isAlignTop = true;
        widget.isAlignBottom = true;
        widget.left = 0;
        widget.right = 0;
        widget.top = 0;
        widget.bottom = 0;

        const sprite = overlay.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.color = new Color(255, 255, 255, 255);
        sprite.spriteFrame = this.spriteFrame;

        this.node.insertChild(overlay, 0);
        this.overlayNode = overlay;
    }

    protected update(): void {
        if (!this.texture || this.grainStrength <= 0) {
            return;
        }
        this.frameCounter += 1;
        if (this.frameCounter < this.grainIntervalFrames) {
            return;
        }
        this.frameCounter = 0;
        this.grainSeed += 1;
        this.refreshTexture();
        this.texture.uploadData(this.pixels);
    }

    protected onDestroy(): void {
        if (this.overlayNode && this.overlayNode.isValid) {
            this.overlayNode.destroy();
        }
        if (this.spriteFrame && this.spriteFrame.isValid) {
            this.spriteFrame.destroy();
        }
        if (this.texture && this.texture.isValid) {
            this.texture.destroy();
        }
        this.overlayNode = null;
        this.spriteFrame = null;
        this.texture = null;
    }

    private buildBasePattern(): void {
        for (let y = 0; y < TEXTURE_HEIGHT; y += 1) {
            const ny = (y / (TEXTURE_HEIGHT - 1) - 0.5) * 2;
            for (let x = 0; x < TEXTURE_WIDTH; x += 1) {
                const nx = (x / (TEXTURE_WIDTH - 1) - 0.5) * 2;
                const distance = Math.sqrt(nx * nx + ny * ny) / Math.SQRT2;
                const vignette = Math.pow(
                    Math.max(0, (distance - 0.42) / 0.58),
                    1.5,
                ) * this.vignetteStrength;
                const dither = (BAYER8[y & 7][x & 7] / 63 - 0.5) * this.ditherStrength;
                this.basePattern[y * TEXTURE_WIDTH + x] = vignette + dither;
            }
        }
    }

    private refreshTexture(): void {
        for (let y = 0; y < TEXTURE_HEIGHT; y += 1) {
            for (let x = 0; x < TEXTURE_WIDTH; x += 1) {
                const index = y * TEXTURE_WIDTH + x;
                const grain = (this.hash(x, y, this.grainSeed) - 0.5) * this.grainStrength;
                const alpha = this.basePattern[index] + grain;
                const offset = index * 4;
                const light = alpha < 0;
                this.pixels[offset] = light ? 255 : 0;
                this.pixels[offset + 1] = light ? 255 : 0;
                this.pixels[offset + 2] = light ? 255 : 0;
                this.pixels[offset + 3] = Math.min(120, Math.max(0, Math.round(Math.abs(alpha))));
            }
        }
    }

    private hash(x: number, y: number, seed: number): number {
        let value = Math.imul(x + seed * 13, 374761393) ^ Math.imul(y + seed * 7, 668265263);
        value = Math.imul(value ^ (value >>> 13), 1274126177);
        return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
    }
}
