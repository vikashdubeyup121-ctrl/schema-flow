import { memo, type ReactNode } from 'react';
import { getSmoothStepPath, EdgeLabelRenderer, type EdgeProps } from '@/lib/reactflow';
import type { RelationshipEdgeData } from '../../types/CanvasNode';
import { useCanvasHoverStore } from '../../stores/canvasHover.store';
import { REVIEW_STATE_COLORS } from '../../constants/canvas.constants';

function CardinalityMarker({
  cx,
  cy,
  type,
  isMany,
  isOptional,
}: {
  cx: number;
  cy: number;
  type: 'source' | 'target';
  isMany: boolean;
  isOptional?: boolean;
}): ReactNode {
  const size = 10;
  const dir = type === 'source' ? 1 : -1;
  const offset = -dir * size;
  const circleX = -dir * (isMany ? size + 4 : 7);

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      {isMany ? (
        <>
          <line x1={offset} y1={-size / 2} x2={0} y2={0} stroke="currentColor" strokeWidth={1.5} />
          <line x1={offset} y1={size / 2} x2={0} y2={0} stroke="currentColor" strokeWidth={1.5} />
          <line x1={offset} y1={0} x2={0} y2={0} stroke="currentColor" strokeWidth={1.5} />
        </>
      ) : (
        <line x1={0} y1={-size / 2} x2={0} y2={size / 2} stroke="currentColor" strokeWidth={1.5} />
      )}
      {isOptional && (
        <circle
          cx={circleX}
          cy={0}
          r={3.2}
          fill="hsl(var(--canvas))"
          stroke="currentColor"
          strokeWidth={1.5}
        />
      )}
    </g>
  );
}

function formatCardinalityLabel(
  relationshipType: string,
  leftOptional?: boolean,
  rightOptional?: boolean,
): string {
  const left = relationshipType === 'MANY_TO_ONE' || relationshipType === 'MANY_TO_MANY'
    ? (leftOptional ? '0..N' : 'N')
    : (leftOptional ? '0..1' : '1');
  const right = relationshipType === 'ONE_TO_MANY' || relationshipType === 'MANY_TO_MANY'
    ? (rightOptional ? '0..N' : 'N')
    : (rightOptional ? '0..1' : '1');
  return `${left}:${right}`;
}

export const RelationshipEdge = memo(function RelationshipEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps & { data?: RelationshipEdgeData }): ReactNode {
  const highlightedEdgeIds = useCanvasHoverStore((s) => s.highlightedEdgeIds);
  const isHighlighted = highlightedEdgeIds.has(id);

  const reviewState = data?.reviewState ?? 'published';
  const reviewColor = REVIEW_STATE_COLORS[reviewState];
  const isDeleted = reviewState === 'deleted';

  const strokeColor =
    reviewState !== 'published' && reviewState !== 'unchanged'
      ? reviewColor
      : (selected ?? isHighlighted)
        ? 'hsl(var(--selected))'
        : 'hsl(var(--muted-foreground))';

  const strokeWidth = (selected ?? isHighlighted) ? 2.25 : 1.5;
  const strokeDasharray = isDeleted ? '6 3' : (data?.leftOptional || data?.rightOptional) ? '4 2' : undefined;

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 8,
  });

  const relationshipType = data?.relationshipType ?? 'ONE_TO_MANY';
  const isSourceMany = relationshipType === 'MANY_TO_ONE' || relationshipType === 'MANY_TO_MANY';
  const isTargetMany = relationshipType === 'ONE_TO_MANY' || relationshipType === 'MANY_TO_MANY';

  const midX = (sourceX + targetX) / 2;
  const midY = (sourceY + targetY) / 2;

  return (
    <>
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={12}
        className="cursor-pointer"
      />

      <path
        d={edgePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        className="transition-colors duration-150"
        style={{ color: strokeColor }}
      />

      <g style={{ color: strokeColor }}>
        <CardinalityMarker
          cx={sourceX}
          cy={sourceY}
          type="source"
          isMany={isSourceMany}
          isOptional={!!data?.leftOptional}
        />
        <CardinalityMarker
          cx={targetX}
          cy={targetY}
          type="target"
          isMany={isTargetMany}
          isOptional={!!data?.rightOptional}
        />
      </g>

      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX ?? midX}px, ${labelY ?? midY}px)`,
            pointerEvents: 'none',
          }}
          className="text-[10px] font-medium text-muted-foreground bg-card/95 border border-border/70 px-1.5 py-0.5 rounded shadow-xs"
        >
          {formatCardinalityLabel(relationshipType, data?.leftOptional, data?.rightOptional)}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});
