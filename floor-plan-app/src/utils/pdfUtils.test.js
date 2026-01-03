import { describe, it, expect, vi } from 'vitest';
import { parseDimension, inferScale } from './pdfUtils';

vi.mock('react-pdf', () => ({
    pdfjs: {
        OPS: {
            moveTo: 'moveTo',
            lineTo: 'lineTo',
            constructPath: 'constructPath',
        },
    },
}));

describe('parseDimension', () => {
    it('parses meters correctly', () => {
        expect(parseDimension('3.5m')).toBe(3.5);
        expect(parseDimension('3.5 m')).toBe(3.5);
    });

    it('parses millimeters correctly', () => {
        expect(parseDimension('3500')).toBe(3.5);
    });

    it('parses feet and inches correctly', () => {
        // 12' 6" = 12 * 0.3048 + 6 * 0.0254 = 3.6576 + 0.1524 = 3.81
        expect(parseDimension('12\' 6"')).toBeCloseTo(3.81);
        expect(parseDimension('12\'6"')).toBeCloseTo(3.81);
    });

    it('returns null for invalid input', () => {
        expect(parseDimension('abc')).toBeNull();
    });
});

describe('inferScale', () => {
    it('infers scale correctly from matching text and line', () => {
        const textItems = [
            { str: '3.0m', x: 100, y: 100, width: 20, height: 10 }
        ];
        const lines = [
            // Line of length 300 pixels, centered near text
            // Center of text is (110, 105)
            // Line from (0, 105) to (300, 105) -> center (150, 105) -> dist 40 -> match
            { start: { x: 0, y: 105 }, end: { x: 300, y: 105 } }
        ];

        // Expected scale: 300 pixels / 3.0 meters = 100 px/m
        const scale = inferScale(textItems, lines);
        expect(scale).toBe(100);
    });

    it('ignores lines too far away', () => {
        const textItems = [
            { str: '3.0m', x: 100, y: 100, width: 20, height: 10 }
        ];
        const lines = [
            // Line far away
            { start: { x: 0, y: 200 }, end: { x: 300, y: 200 } }
        ];

        const scale = inferScale(textItems, lines);
        expect(scale).toBeNull();
    });

    it('handles multiple matches and takes median', () => {
        const textItems = [
            { str: '2.0m', x: 100, y: 100, width: 20, height: 10 },
            { str: '4.0m', x: 100, y: 200, width: 20, height: 10 }
        ];
        const lines = [
            // Match 1: 200px / 2m = 100 px/m
            { start: { x: 0, y: 105 }, end: { x: 200, y: 105 } },
            // Match 2: 800px / 4m = 200 px/m
            { start: { x: 0, y: 205 }, end: { x: 800, y: 205 } }
        ];

        // Median of 100 and 200 is 200 (if sorted [100, 200], index 1 is 200)
        // Wait, floor(2/2) = 1. So index 1.
        const scale = inferScale(textItems, lines);
        expect(scale).toBe(200);
    });
});
