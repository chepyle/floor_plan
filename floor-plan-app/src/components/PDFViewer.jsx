import { useState, useRef } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import CanvasLayer from './CanvasLayer';
import { extractPageData, extractDataFromImage, inferScale } from '../utils/pdfUtils';

// Set worker source
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
).toString();

const PDFViewer = ({ file: initialFile }) => {
    const [file, setFile] = useState(initialFile);
    const [numPages, setNumPages] = useState(null);
    const [pageNumber, setPageNumber] = useState(1);
    const [pageDimensions, setPageDimensions] = useState({ width: 0, height: 0 });
    const [mode, setMode] = useState('none');
    const [scale, setScale] = useState(null); // pixels per meter
    const [units, setUnits] = useState('metric'); // 'metric' or 'imperial'
    const [furniture, setFurniture] = useState([]);
    const [pageRef, setPageRef] = useState(null);
    const fileInputRef = useRef(null);
    const pdfInputRef = useRef(null);

    const [newFurnitureWidth, setNewFurnitureWidth] = useState(2);
    const [newFurnitureDepth, setNewFurnitureDepth] = useState(1);
    const [newFurnitureRotation, setNewFurnitureRotation] = useState(0);

    const loadPDF = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setFile(file);
        setPageNumber(1);
        setScale(null);
        setFurniture([]);
        e.target.value = null;
    };

    function onDocumentLoadSuccess({ numPages }) {
        setNumPages(numPages);
    }

    function onPageLoadSuccess(page) {
        setPageRef(page);
        const viewport = page.getViewport({ scale: 1 });
        setPageDimensions({ width: viewport.width, height: viewport.height });
    }

    const handleAutoCalibrate = async () => {
        if (!pageRef) return;
        try {

            console.log("Starting auto-calibration...");
            let { textItems, lines } = await extractPageData(pageRef);
            console.log(`Extracted data: ${textItems.length} text items, ${lines.length} lines`);

            if (textItems.length === 0) {
                console.log("No vector text found, attempting OCR...");
                // Render page to canvas for OCR
                const viewport = pageRef.getViewport({ scale: 1.5 }); // Higher scale for better OCR
                const canvas = document.createElement('canvas');
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                const context = canvas.getContext('2d');
                await pageRef.render({ canvasContext: context, viewport }).promise;

                const ocrData = await extractDataFromImage(canvas);
                textItems = ocrData.textItems;
                lines = ocrData.lines;
                console.log(`OCR complete: ${textItems.length} text items, ${lines.length} lines`);
            }

            const inferredScale = inferScale(textItems, lines);
            if (inferredScale) {
                const confirmed = confirm(`Inferred scale: ${inferredScale.toFixed(2)} px/m. Use this scale?`);
                if (confirmed) {
                    setScale(inferredScale);
                }
            } else {
                alert("Could not infer scale automatically. Please calibrate manually.");
            }
        } catch (error) {
            console.error("Error auto-calibrating:", error);
            alert(`Error during auto-calibration:\n${error.message}\n\nCheck console for details.`);
        }
    };

    const addFurniture = () => {
        if (!scale) {
            alert("Please calibrate the scale first.");
            return;
        }

        let widthPixels, heightPixels;

        if (units === 'metric') {
            widthPixels = parseFloat(newFurnitureWidth) * scale;
            heightPixels = parseFloat(newFurnitureDepth) * scale;
        } else {
            // Convert feet to meters, then to pixels
            widthPixels = (parseFloat(newFurnitureWidth) * 0.3048) * scale;
            heightPixels = (parseFloat(newFurnitureDepth) * 0.3048) * scale;
        }

        const newFurniture = {
            id: `furniture-${Date.now()}`,
            x: 100,
            y: 100,
            width: widthPixels,
            height: heightPixels,
            rotation: parseFloat(newFurnitureRotation),
            color: 'rgba(0, 128, 0, 0.5)',
        };
        setFurniture([...furniture, newFurniture]);
    };

    const saveLayout = () => {
        const data = {
            scale,
            units,
            furniture,
        };
        const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'floor_plan_layout.json';
        a.click();
        URL.revokeObjectURL(url);
    };

    const loadLayout = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                if (data.scale) setScale(data.scale);
                if (data.units) setUnits(data.units);
                if (data.furniture) setFurniture(data.furniture);
            } catch (err) {
                alert('Invalid JSON file');
            }
        };
        reader.readAsText(file);
        e.target.value = null; // reset input
    };

    const changePage = (offset) => {
        setPageNumber(prevPageNumber => {
            const newPageNumber = prevPageNumber + offset;
            if (newPageNumber >= 1 && newPageNumber <= numPages) {
                return newPageNumber;
            }
            return prevPageNumber;
        });
    };

    const handleAIAutoCalibrate = async () => {
        if (!file) return;

        let fileToUpload = null;
        if (typeof file === 'string') {
            try {
                const response = await fetch(file);
                if (!response.ok) throw new Error(`Failed to fetch PDF: ${response.statusText}`);
                const blob = await response.blob();
                fileToUpload = new File([blob], "floor_plan.pdf", { type: "application/pdf" });
            } catch (e) {
                console.error("Fetch error:", e);
                alert(`Could not fetch PDF file for analysis: ${e.message}`);
                return;
            }
        } else {
            fileToUpload = file;
        }

        const formData = new FormData();
        formData.append('file', fileToUpload);

        try {
            const response = await fetch('http://localhost:8000/analyze', {
                method: 'POST',
                body: formData,
            });

            if (!response.ok) {
                throw new Error(`Server error: ${response.statusText}`);
            }

            const data = await response.json();
            console.log("AI Analysis:", data);

            if (data.inferred_scale) {
                const confirmed = confirm(`AI Inferred scale: ${data.inferred_scale.toFixed(2)} px/m.\nNotes: ${data.notes || ''}\nUse this scale?`);
                if (confirmed) {
                    setScale(data.inferred_scale);
                }
            } else {
                alert(`AI could not determine a consistent scale.\nNotes: ${data.notes || ''}\nDimensions found: ${data.dimensions?.length || 0}`);
            }

        } catch (error) {
            console.error("Error calling AI backend:", error);
            alert("Error during AI analysis. Ensure backend is running.");
        }
    };

    return (
        <div className="pdf-wrapper">
            <div className="toolbar" style={{ marginBottom: '10px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px' }}>
                <button disabled={pageNumber <= 1} onClick={() => changePage(-1)}>Previous</button>
                <button disabled={pageNumber >= numPages} onClick={() => changePage(1)}>Next</button>
                <span style={{ marginRight: '10px' }}>Page {pageNumber} of {numPages || '--'}</span>

                <button onClick={handleAIAutoCalibrate} style={{ background: '#e6f7ff' }}>AI Auto-Calibrate</button>
                <button onClick={handleAutoCalibrate}>Auto-Calibrate (Local)</button>
                <button onClick={() => setMode('calibrate')} style={{ background: mode === 'calibrate' ? '#ddd' : '' }}>Calibrate</button>
                <button onClick={() => setMode('measure')} style={{ background: mode === 'measure' ? '#ddd' : '' }}>Measure</button>

                <div style={{ borderLeft: '1px solid #ccc', paddingLeft: '5px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <input
                        type="number"
                        value={newFurnitureWidth}
                        onChange={(e) => setNewFurnitureWidth(e.target.value)}
                        placeholder={`W (${units === 'metric' ? 'm' : 'ft'})`}
                        style={{ width: '80px' }}
                        className="toolbar-input"
                    />
                    x
                    <input
                        type="number"
                        value={newFurnitureDepth}
                        onChange={(e) => setNewFurnitureDepth(e.target.value)}
                        placeholder={`D (${units === 'metric' ? 'm' : 'ft'})`}
                        style={{ width: '80px' }}
                        className="toolbar-input"
                    />
                    <input
                        type="number"
                        value={newFurnitureRotation}
                        onChange={(e) => setNewFurnitureRotation(e.target.value)}
                        placeholder="Rot (°)"
                        style={{ width: '70px' }}
                        className="toolbar-input"
                    />
                    <button onClick={addFurniture}>Add Furniture</button>
                </div>

                <button onClick={saveLayout}>Save</button>
                <button onClick={() => fileInputRef.current.click()}>Load Layout</button>
                <input
                    type="file"
                    ref={fileInputRef}
                    style={{ display: 'none' }}
                    accept=".json"
                    onChange={loadLayout}
                />

                <button onClick={() => pdfInputRef.current.click()}>Load PDF</button>
                <input
                    type="file"
                    ref={pdfInputRef}
                    style={{ display: 'none' }}
                    accept=".pdf"
                    onChange={loadPDF}
                />
                <button onClick={() => setMode('none')}>Stop</button>
                <button onClick={() => setUnits(u => u === 'metric' ? 'imperial' : 'metric')}>
                    {units === 'metric' ? 'Switch to Imperial' : 'Switch to Metric'}
                </button>
                <span>Scale: {scale ? scale.toFixed(2) : 'Not set'} px/m</span>
            </div>
            <div className="pdf-container" style={{ position: 'relative', display: 'inline-block' }}>
                <Document file={file} onLoadSuccess={onDocumentLoadSuccess}>
                    <Page
                        pageNumber={pageNumber}
                        onLoadSuccess={onPageLoadSuccess}
                        renderTextLayer={false}
                        renderAnnotationLayer={false}
                    />
                </Document>
                {pageDimensions.width > 0 && (
                    <CanvasLayer
                        width={pageDimensions.width}
                        height={pageDimensions.height}
                        mode={mode}
                        scale={scale}
                        units={units}
                        onCalibrationComplete={setScale}
                        furniture={furniture}
                        setFurniture={setFurniture}
                    />
                )}
            </div>
        </div>
    );
};

export default PDFViewer;
