/**
 * The marks of the payment methods that aren't card brands, drawn like the card icons
 * (IconCard.js): 16 high, with the same thin border. Their names are next to them for screen
 * readers, so the drawings themselves are hidden from them (PaymentIcons.js).
 */
import React from 'react';

const Frame = ({ className, width, fill = '#FFF', bordered = true, children }) => (
  <svg
    className={className}
    width={width}
    height="16"
    viewBox={`0 0 ${width} 16`}
    xmlns="http://www.w3.org/2000/svg"
    focusable="false"
  >
    <rect
      x=".25"
      y=".25"
      width={width - 0.5}
      height="15.5"
      rx="2"
      fill={fill}
      {...(bordered ? { stroke: '#000', strokeOpacity: '.2', strokeWidth: '.5' } : {})}
    />
    {children}
  </svg>
);

const Word = ({ x, size = 7.5, weight = 500, children }) => (
  <text
    x={x}
    y="10.7"
    fill="#000"
    fontFamily="Inter, system-ui, -apple-system, 'Segoe UI', Arial, sans-serif"
    fontSize={size}
    fontWeight={weight}
    letterSpacing="-.1"
  >
    {children}
  </text>
);

export const ApplePayMark = ({ className }) => (
  <Frame className={className} width={30}>
    <g transform="translate(4 3.2) scale(.36)" fill="#000">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09z" />
      <path d="M15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </g>
    <Word x={12.6}>Pay</Word>
  </Frame>
);

// Google's logo keeps its own four colours (the same drawing as socialLoginLogos.js)
export const GooglePayMark = ({ className }) => (
  <Frame className={className} width={32}>
    <g transform="translate(4.4 4.1) scale(.39)">
      <path
        d="M19.6 10.227c0-.709-.064-1.39-.182-2.045H10v3.868h5.382a4.6 4.6 0 01-1.996 3.018v2.51h3.232c1.891-1.742 2.982-4.305 2.982-7.35z"
        fill="#4285F4"
      />
      <path
        d="M10 20c2.7 0 4.964-.895 6.618-2.423l-3.232-2.509c-.895.6-2.04.955-3.386.955-2.605 0-4.81-1.76-5.595-4.123H1.064v2.59A9.996 9.996 0 0010 20z"
        fill="#34A853"
      />
      <path
        d="M4.405 11.9c-.2-.6-.314-1.24-.314-1.9 0-.66.114-1.3.314-1.9V5.51H1.064A9.996 9.996 0 000 10c0 1.614.386 3.14 1.064 4.49l3.34-2.59z"
        fill="#FBBC05"
      />
      <path
        d="M10 3.977c1.468 0 2.786.505 3.823 1.496l2.868-2.868C14.959.99 12.695 0 10 0 6.09 0 2.71 2.24 1.064 5.51l3.34 2.59C5.192 5.736 7.396 3.977 10 3.977z"
        fill="#EA4335"
      />
    </g>
    <Word x={14}>Pay</Word>
  </Frame>
);

export const KlarnaMark = ({ className }) => (
  <Frame className={className} width={34} fill="#FFA8CD" bordered={false}>
    <Word x={4.4} size={7.2} weight={700}>
      Klarna.
    </Word>
  </Frame>
);
