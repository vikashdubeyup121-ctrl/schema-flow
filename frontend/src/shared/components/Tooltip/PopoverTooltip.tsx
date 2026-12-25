import { useState, useRef, type ReactNode, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

interface PopoverTooltipProps {
  children: ReactNode;
  content?: ReactNode;
  title?: string;
  className?: string;
  style?: CSSProperties;
}

export function PopoverTooltip({
  children,
  content,
  title = 'Column Note',
  className = 'inline-flex',
  style,
}: PopoverTooltipProps): ReactNode {
  const [show, setShow] = useState(false);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);

  const handleMouseEnter = () => {
    if (!content) return;
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setCoords({
        x: rect.left + rect.width / 2,
        y: rect.top - 8,
      });
    }
    setShow(true);
  };

  const handleMouseLeave = () => {
    setShow(false);
  };

  return (
    <>
      <div
        ref={triggerRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={className}
        style={style}
      >
        {children}
      </div>
      {show && content &&
        createPortal(
          <div
            className="fixed z-[9999] px-3 py-2 text-xs text-popover-foreground bg-popover border border-border rounded-md shadow-xl pointer-events-none transform -translate-x-1/2 -translate-y-full max-w-[340px] whitespace-pre-wrap break-words"
            style={{ left: coords.x, top: coords.y }}
          >
            {title && (
              <div className="font-semibold text-muted-foreground mb-1 border-b border-border pb-1">
                {title}
              </div>
            )}
            {content}
            <div className="absolute left-1/2 bottom-0 transform -translate-x-1/2 translate-y-1/2 w-2 h-2 bg-popover border-r border-b border-border rotate-45" />
          </div>,
          document.body
        )}
    </>
  );
}
