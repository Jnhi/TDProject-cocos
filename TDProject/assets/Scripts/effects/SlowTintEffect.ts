import { _decorator, Color, Component, MeshRenderer, Vec3 } from 'cc';
import type { Enemy } from '../Enemy';

const { ccclass } = _decorator;

/** 减速时叠加的淡蓝色。 */
const SLOW_ALBEDO = new Color(138, 200, 255, 255);
/** 轻微自发光；builtin-standard.effect 中 emissive 是 vec4。 */
const SLOW_EMISSIVE = new Color(32, 78, 120, 255);
/**
 * builtin-standard.effect 中 emissiveScale 的 target 是 emissiveScaleParam.xyz，
 * 实际类型是 vec3，必须传 Vec3，不能传数字。
 */
const SLOW_EMISSIVE_SCALE = new Vec3(0.35, 0.35, 0.35);
/** 固有色向淡蓝混合的比例。 */
const SLOW_ALBEDO_MIX = 0.28;

interface MaterialSlot {
    material: any;
    mainColor: Color;
    emissive: Color;
    emissiveScale: Vec3;
}

function readColor(value: any, fallback: Color): Color {
    if (value && typeof value.r === 'number' && typeof value.g === 'number' && typeof value.b === 'number') {
        const alpha = typeof value.a === 'number' ? value.a : 255;
        return new Color(value.r, value.g, value.b, alpha);
    }
    if (value && typeof value.x === 'number' && typeof value.y === 'number' && typeof value.z === 'number') {
        const alpha = typeof value.w === 'number' ? value.w * 255 : 255;
        return new Color(value.x * 255, value.y * 255, value.z * 255, alpha);
    }
    return fallback.clone();
}

function readVec3(value: any, fallback: Vec3): Vec3 {
    if (value && typeof value.x === 'number' && typeof value.y === 'number' && typeof value.z === 'number') {
        return new Vec3(value.x, value.y, value.z);
    }
    if (value && typeof value.r === 'number' && typeof value.g === 'number' && typeof value.b === 'number') {
        return new Vec3(value.r / 255, value.g / 255, value.b / 255);
    }
    return fallback.clone();
}

function mixColor(base: Color, target: Color, amount: number): Color {
    return new Color(
        Math.round(base.r + (target.r - base.r) * amount),
        Math.round(base.g + (target.g - base.g) * amount),
        Math.round(base.b + (target.b - base.b) * amount),
        base.a,
    );
}

/**
 * 敌人减速表现。
 *
 * 通过每个 MeshRenderer 自己的 MaterialInstance 叠加淡蓝色，
 * 不修改共享材质，避免同类型怪物一起变色。
 */
@ccclass('SlowTintEffect')
export class SlowTintEffect extends Component {
    private enemy: Enemy | null = null;
    private slots: MaterialSlot[] = [];
    private initialized = false;
    private applied = false;

    /** 绑定敌人并缓存所有材质原始参数。 */
    public initialize(enemy: Enemy): void {
        if (this.initialized) {
            return;
        }
        this.initialized = true;
        this.enemy = enemy;

        const renderers = this.node.getComponentsInChildren(MeshRenderer);
        for (const renderer of renderers) {
            const slotCount = Math.max(1, renderer.materials?.length ?? 1);
            for (let index = 0; index < slotCount; index += 1) {
                const material = renderer.getMaterialInstance(index) as any;
                if (!material || typeof material.setProperty !== 'function') {
                    continue;
                }
                this.slots.push({
                    material,
                    mainColor: readColor(
                        material.getProperty?.('mainColor'),
                        new Color(255, 255, 255, 255),
                    ),
                    emissive: readColor(
                        material.getProperty?.('emissive'),
                        new Color(0, 0, 0, 255),
                    ),
                    emissiveScale: readVec3(
                        material.getProperty?.('emissiveScale'),
                        new Vec3(1, 1, 1),
                    ),
                });
            }
        }
    }

    protected update(): void {
        if (!this.initialized || !this.enemy) {
            return;
        }

        const shouldTint = this.enemy.isSlowed;
        if (shouldTint === this.applied) {
            return;
        }

        this.applied = shouldTint;
        for (const slot of this.slots) {
            if (this.applied) {
                slot.material.setProperty('mainColor', mixColor(slot.mainColor, SLOW_ALBEDO, SLOW_ALBEDO_MIX));
                slot.material.setProperty('emissive', SLOW_EMISSIVE);
                slot.material.setProperty('emissiveScale', SLOW_EMISSIVE_SCALE);
            } else {
                slot.material.setProperty('mainColor', slot.mainColor);
                slot.material.setProperty('emissive', slot.emissive);
                slot.material.setProperty('emissiveScale', slot.emissiveScale);
            }
        }
    }
}
