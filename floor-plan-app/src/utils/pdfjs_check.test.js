import { describe, it, expect } from 'vitest';
import { pdfjs } from 'react-pdf';

describe('pdfjs configuration', () => {
    it('should have OPS defined', () => {
        expect(pdfjs.OPS).toBeDefined();
        expect(pdfjs.OPS.moveTo).toBeDefined();
        expect(pdfjs.OPS.lineTo).toBeDefined();
    });
});
