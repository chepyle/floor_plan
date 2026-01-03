import { pdfjs } from 'react-pdf';
import Tesseract from 'tesseract.js';

export const extractDataFromImage = async (canvas) => {
    // 1. OCR
    const result = await Tesseract.recognize(
        canvas,
        'eng',
        { logger: m => console.log(m) }
    );

    if (!result || !result.data || !result.data.words) {
        console.warn("Tesseract did not return words:", result);
        return { textItems: [], lines: [] };
    }

    const { data: { words } } = result;

    const textItems = words.map(w => ({
        str: w.text,
        x: w.bbox.x0,
        y: w.bbox.y0, // Top-left, pdfjs uses bottom-left usually but we'll adapt
        width: w.bbox.x1 - w.bbox.x0,
        height: w.bbox.y1 - w.bbox.y0,
        // Note: PDF coords are usually y-up, canvas is y-down. 
        // We need to be consistent. inferScale uses Euclidean distance so it's fine 
        // as long as lines use same system.
    }));

    // 2. Line Detection (Simple Horizontal/Vertical)
    const ctx = canvas.getContext('2d');
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { width, height, data } = imageData;
    const lines = [];

    const isDark = (x, y) => {
        const i = (y * width + x) * 4;
        // Simple threshold: R+G+B < 382 (128*3)
        return (data[i] + data[i + 1] + data[i + 2]) < 380 && data[i + 3] > 128;
    };

    // Horizontal scan
    for (let y = 0; y < height; y += 2) { // skip rows for speed
        let startX = -1;
        for (let x = 0; x < width; x++) {
            if (isDark(x, y)) {
                if (startX === -1) startX = x;
            } else {
                if (startX !== -1) {
                    if (x - startX > 20) { // Min length
                        lines.push({ start: { x: startX, y }, end: { x, y } });
                    }
                    startX = -1;
                }
            }
        }
    }

    // Vertical scan
    for (let x = 0; x < width; x += 2) {
        let startY = -1;
        for (let y = 0; y < height; y++) {
            if (isDark(x, y)) {
                if (startY === -1) startY = y;
            } else {
                if (startY !== -1) {
                    if (y - startY > 20) {
                        lines.push({ start: { x, y: startY }, end: { x, y } });
                    }
                    startY = -1;
                }
            }
        }
    }

    return { textItems, lines };
};

export const extractPageData = async (page) => {
    const textContent = await page.getTextContent();
    const operatorList = await page.getOperatorList();

    if (!textContent || !textContent.items) {
        console.warn("getTextContent returned invalid data:", textContent);
        return { textItems: [], lines: [] };
    }

    const textItems = textContent.items.map(item => ({
        str: item.str,
        x: item.transform[4],
        y: item.transform[5],
        width: item.width,
        height: item.height,
    }));

    const lines = [];
    let currentPoint = { x: 0, y: 0 };
    let path = [];

    // Simple parser for PDF operators to find lines
    // pdfjs operator names map: https://github.com/mozilla/pdf.js/blob/master/src/shared/util.js
    const OPS = pdfjs.OPS;
    if (!OPS) {
        throw new Error("pdfjs.OPS is undefined. This might be due to a version mismatch or missing import.");
    }

    for (let i = 0; i < operatorList.fnArray.length; i++) {
        const fn = operatorList.fnArray[i];
        const args = operatorList.argsArray[i];

        if (fn === OPS.moveTo) {
            currentPoint = { x: args[0], y: args[1] };
            path = [currentPoint];
        } else if (fn === OPS.lineTo) {
            const nextPoint = { x: args[0], y: args[1] };
            lines.push({ start: currentPoint, end: nextPoint });
            currentPoint = nextPoint;
            path.push(currentPoint);
        } else if (fn === OPS.constructPath) {
            // constructPath is a sequence of moves and lines
            const ops = args[0];
            const coords = args[1];
            let coordIndex = 0;
            let curr = { x: 0, y: 0 };

            for (let j = 0; j < ops.length; j++) {
                const op = ops[j];
                if (op === OPS.moveTo) {
                    curr = { x: coords[coordIndex], y: coords[coordIndex + 1] };
                    coordIndex += 2;
                } else if (op === OPS.lineTo) {
                    const next = { x: coords[coordIndex], y: coords[coordIndex + 1] };
                    lines.push({ start: curr, end: next });
                    curr = next;
                    coordIndex += 2;
                }
            }
        }
    }

    return { textItems, lines };
};

export const parseDimension = (text) => {
    // Regex for "3.5m", "3.5 m", "3500", "12' 6""
    const metersRegex = /([\d.]+)\s*m/;
    const mmRegex = /^(\d{3,})$/; // Assume 3+ digits without unit is mm
    const feetRegex = /(\d+)'\s*(\d+)"?/;

    let match = text.match(metersRegex);
    if (match) return parseFloat(match[1]);

    match = text.match(mmRegex);
    if (match) return parseFloat(match[1]) / 1000;

    match = text.match(feetRegex);
    if (match) return parseFloat(match[1]) * 0.3048 + parseFloat(match[2]) * 0.0254;

    return null;
};

export const inferScale = (textItems, lines) => {
    const matches = [];

    textItems.forEach(item => {
        const value = parseDimension(item.str);
        if (!value) return;

        // Find nearby lines
        // Heuristic: distance from text center to line segment
        const textCenter = { x: item.x + item.width / 2, y: item.y + item.height / 2 };

        lines.forEach(line => {
            // Calculate distance from text center to line segment
            const x = textCenter.x;
            const y = textCenter.y;
            const x1 = line.start.x;
            const y1 = line.start.y;
            const x2 = line.end.x;
            const y2 = line.end.y;

            const A = x - x1;
            const B = y - y1;
            const C = x2 - x1;
            const D = y2 - y1;

            const dot = A * C + B * D;
            const len_sq = C * C + D * D;
            let param = -1;
            if (len_sq !== 0) // in case of 0 length line
                param = dot / len_sq;

            let xx, yy;

            if (param < 0) {
                xx = x1;
                yy = y1;
            } else if (param > 1) {
                xx = x2;
                yy = y2;
            } else {
                xx = x1 + param * C;
                yy = y1 + param * D;
            }

            const dx = x - xx;
            const dy = y - yy;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < 20) { // Tighter threshold (20px) since we measure to the line itself
                const lineLength = Math.sqrt(len_sq);

                // Avoid zero-length lines or very short lines
                if (lineLength > 10) {
                    matches.push({
                        text: item.str,
                        value,
                        lineLength,
                        scale: lineLength / value // pixels per meter
                    });
                }
            }
        });
    });

    if (matches.length === 0) return null;

    // Filter outliers or just take the median/average
    // For now, let's take the median
    matches.sort((a, b) => a.scale - b.scale);
    const medianMatch = matches[Math.floor(matches.length / 2)];

    return medianMatch.scale;
};
