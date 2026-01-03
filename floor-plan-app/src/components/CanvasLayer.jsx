import { Stage, Layer, Circle, Line, Text, Rect, Transformer } from 'react-konva';
import { useState, useEffect, useRef } from 'react';

const CanvasLayer = ({ width, height, mode, scale, units, onCalibrationComplete, furniture = [], setFurniture }) => {
    const [points, setPoints] = useState([]);
    const [lines, setLines] = useState([]);
    const [tempPoint, setTempPoint] = useState(null);
    const [selectedId, selectShape] = useState(null);
    const trRef = useRef();

    useEffect(() => {
        // Reset points when mode changes
        setPoints([]);
        setTempPoint(null);
        selectShape(null);
    }, [mode]);

    useEffect(() => {
        if (selectedId && trRef.current) {
            // attach transformer manually
            const stage = trRef.current.getStage();
            const node = stage.findOne('.' + selectedId);
            if (node) {
                trRef.current.nodes([node]);
                trRef.current.getLayer().batchDraw();
            }
        } else if (trRef.current) {
            trRef.current.nodes([]);
        }
    }, [selectedId, furniture]);

    const handleStageClick = (e) => {
        const clickedOnEmpty = e.target === e.target.getStage();
        if (clickedOnEmpty) {
            selectShape(null);
        }

        if (mode === 'none') return;

        // Don't add points if clicking on a shape
        if (!clickedOnEmpty) return;

        const stage = e.target.getStage();
        const pointerPosition = stage.getPointerPosition();

        const newPoints = [...points, pointerPosition];
        setPoints(newPoints);

        if (newPoints.length === 2) {
            if (mode === 'calibrate') {
                const distPixels = Math.sqrt(
                    Math.pow(newPoints[1].x - newPoints[0].x, 2) +
                    Math.pow(newPoints[1].y - newPoints[0].y, 2)
                );
                const realDist = prompt(`Enter the real distance in ${units === 'metric' ? 'meters' : 'feet'}:`);
                if (realDist) {
                    let meters = parseFloat(realDist);
                    if (units === 'imperial') {
                        meters = meters * 0.3048;
                    }
                    onCalibrationComplete(distPixels / meters);
                }
                setPoints([]);
            } else if (mode === 'measure') {
                if (!scale) {
                    alert("Please calibrate first!");
                    setPoints([]);
                    return;
                }
                setLines([...lines, { start: newPoints[0], end: newPoints[1] }]);
                setPoints([]);
            }
        }
    };

    const handleMouseMove = (e) => {
        if (points.length === 1) {
            const stage = e.target.getStage();
            setTempPoint(stage.getPointerPosition());
        }
    };

    return (
        <Stage
            width={width}
            height={height}
            onMouseDown={handleStageClick}
            onMouseMove={handleMouseMove}
            style={{ position: 'absolute', top: 0, left: 0 }}
        >
            <Layer>
                {/* Existing Lines */}
                {lines.map((line, i) => {
                    const distPixels = Math.sqrt(
                        Math.pow(line.end.x - line.start.x, 2) +
                        Math.pow(line.end.y - line.start.y, 2)
                    );
                    let distText = '';
                    if (scale) {
                        const meters = distPixels / scale;
                        if (units === 'metric') {
                            distText = `${meters.toFixed(2)}m`;
                        } else {
                            const totalInches = meters * 39.3701;
                            const feet = Math.floor(totalInches / 12);
                            const inches = Math.round(totalInches % 12);
                            distText = `${feet}' ${inches}"`;
                        }
                    }

                    return (
                        <group key={i}>
                            <Line
                                points={[line.start.x, line.start.y, line.end.x, line.end.y]}
                                stroke="red"
                                strokeWidth={2}
                            />
                            <Text
                                x={(line.start.x + line.end.x) / 2}
                                y={(line.start.y + line.end.y) / 2}
                                text={distText}
                                fill="red"
                                fontSize={16}
                                background="white"
                            />
                        </group>
                    );
                })}

                {/* Furniture */}
                {furniture.map((item, i) => (
                    <Rect
                        key={item.id}
                        id={item.id}
                        name={item.id}
                        x={item.x}
                        y={item.y}
                        width={item.width}
                        height={item.height}
                        rotation={item.rotation || 0}
                        fill={item.color || 'rgba(0, 128, 0, 0.5)'}
                        stroke="black"
                        strokeWidth={1}
                        draggable
                        onClick={(e) => {
                            e.cancelBubble = true;
                            selectShape(item.id);
                        }}
                        onTap={(e) => {
                            e.cancelBubble = true;
                            selectShape(item.id);
                        }}
                        onDragEnd={(e) => {
                            const newFurniture = [...furniture];
                            newFurniture[i] = {
                                ...item,
                                x: e.target.x(),
                                y: e.target.y(),
                            };
                            setFurniture(newFurniture);
                        }}
                        onTransformEnd={(e) => {
                            const node = e.target;
                            const scaleX = node.scaleX();
                            const scaleY = node.scaleY();

                            node.scaleX(1);
                            node.scaleY(1);

                            const newFurniture = [...furniture];
                            newFurniture[i] = {
                                ...item,
                                x: node.x(),
                                y: node.y(),
                                width: Math.max(5, node.width() * scaleX),
                                height: Math.max(5, node.height() * scaleY),
                                rotation: node.rotation(),
                            };
                            setFurniture(newFurniture);
                        }}
                    />
                ))}

                <Transformer ref={trRef} />

                {/* Current Points */}
                {points.map((point, i) => (
                    <Circle key={i} x={point.x} y={point.y} radius={5} fill="blue" />
                ))}

                {/* Temporary Line */}
                {points.length === 1 && tempPoint && (
                    <Line
                        points={[points[0].x, points[0].y, tempPoint.x, tempPoint.y]}
                        stroke="blue"
                        strokeWidth={2}
                        dash={[10, 5]}
                    />
                )}
            </Layer>
        </Stage>
    );
};

export default CanvasLayer;
