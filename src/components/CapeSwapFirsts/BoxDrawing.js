import React from 'react';
import classNames from 'classnames';

import css from './BoxDrawing.module.css';

/**
 * CapeSwap Box Condition Map (1): a plain box drawn by CapeSwap (no studio art), showing the
 * front, the right side and the top together. The seller's dots sit on it; each dot is an HTML
 * button laid over the drawing, so it works with the keyboard and screen readers.
 *
 * A dot's place is saved per face as x and y from 0 to 1:
 *   front: x left to right, y top to bottom
 *   side:  x from the front edge to the back, y top to bottom
 *   top:   x left to right, y from the back edge to the front edge
 */

export const VIEW_WIDTH = 320;
export const VIEW_HEIGHT = 260;

// The front face, and how far back the box goes on screen
const FRONT = { left: 20, top: 80, width: 180, height: 160 };
const DEPTH = { dx: 80, dy: -60 };

/**
 * A place on a face -> a point on the drawing.
 *
 * @param {'front'|'side'|'top'} face
 * @param {number} x 0..1
 * @param {number} y 0..1
 * @returns {{ px: number, py: number }}
 */
export const facePoint = (face, x, y) => {
  if (face === 'side') {
    return {
      px: FRONT.left + FRONT.width + x * DEPTH.dx,
      py: FRONT.top + x * DEPTH.dy + y * FRONT.height,
    };
  }
  if (face === 'top') {
    return {
      px: FRONT.left + x * FRONT.width + (1 - y) * DEPTH.dx,
      py: FRONT.top + (1 - y) * DEPTH.dy,
    };
  }
  return { px: FRONT.left + x * FRONT.width, py: FRONT.top + y * FRONT.height };
};

const inUnit = n => n >= 0 && n <= 1;
const round3 = n => Math.round(n * 1000) / 1000;

/**
 * A point on the drawing -> the face it is on and the place on that face, or null off the box.
 *
 * @param {number} px
 * @param {number} py
 * @returns {{ face: string, x: number, y: number }|null}
 */
export const pointOnBox = (px, py) => {
  const frontX = (px - FRONT.left) / FRONT.width;
  const frontY = (py - FRONT.top) / FRONT.height;
  if (inUnit(frontX) && inUnit(frontY)) {
    return { face: 'front', x: round3(frontX), y: round3(frontY) };
  }
  const topY = 1 - (py - FRONT.top) / DEPTH.dy;
  const topX = (px - FRONT.left - (1 - topY) * DEPTH.dx) / FRONT.width;
  if (inUnit(topX) && inUnit(topY)) {
    return { face: 'top', x: round3(topX), y: round3(topY) };
  }
  const sideX = (px - FRONT.left - FRONT.width) / DEPTH.dx;
  const sideY = (py - FRONT.top - sideX * DEPTH.dy) / FRONT.height;
  if (inUnit(sideX) && inUnit(sideY)) {
    return { face: 'side', x: round3(sideX), y: round3(sideY) };
  }
  return null;
};

const polygon = (face, corners) =>
  corners
    .map(([x, y]) => facePoint(face, x, y))
    .map(({ px, py }) => `${px},${py}`)
    .join(' ');

const FACE_CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];

/**
 * The drawing, with dots laid over it.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.dots [{ key, face, x, y, number, label, selected, onClick, onKeyDown }]
 * @param {Function?} props.onBoxClick (face, x, y) when the seller taps the box (the editor)
 * @param {string} props.drawingLabel what screen readers hear for the drawing
 * @param {boolean?} props.disabled
 * @returns {JSX.Element}
 */
const BoxDrawing = props => {
  const { dots = [], onBoxClick, drawingLabel, disabled, className } = props;

  const handleClick = e => {
    if (!onBoxClick || disabled) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect || rect.width === 0) {
      return;
    }
    const px = ((e.clientX - rect.left) / rect.width) * VIEW_WIDTH;
    const py = ((e.clientY - rect.top) / rect.height) * VIEW_HEIGHT;
    const place = pointOnBox(px, py);
    if (place) {
      onBoxClick(place.face, place.x, place.y);
    }
  };

  return (
    <div
      className={classNames(css.root, className, {
        [css.tappable]: !!onBoxClick && !disabled,
        [css.disabled]: disabled,
      })}
    >
      <svg
        className={css.drawing}
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="img"
        aria-label={drawingLabel}
        onClick={handleClick}
      >
        <polygon className={css.top} points={polygon('top', FACE_CORNERS)} />
        <polygon className={css.side} points={polygon('side', FACE_CORNERS)} />
        <polygon className={css.front} points={polygon('front', FACE_CORNERS)} />
        {/* A window on the front, as on most collectible boxes */}
        <polygon
          className={css.window}
          points={polygon('front', [[0.15, 0.12], [0.85, 0.12], [0.85, 0.78], [0.15, 0.78]])}
        />
      </svg>
      {dots.map(dot => {
        const { px, py } = facePoint(dot.face, dot.x, dot.y);
        return (
          <button
            key={dot.key}
            type="button"
            className={classNames(css.dot, { [css.dotSelected]: dot.selected })}
            style={{
              left: `${(px / VIEW_WIDTH) * 100}%`,
              top: `${(py / VIEW_HEIGHT) * 100}%`,
            }}
            aria-label={dot.label}
            aria-pressed={dot.selected === undefined ? undefined : !!dot.selected}
            onClick={dot.onClick}
            onKeyDown={dot.onKeyDown}
          >
            <span aria-hidden="true">{dot.number}</span>
          </button>
        );
      })}
    </div>
  );
};

export default BoxDrawing;
