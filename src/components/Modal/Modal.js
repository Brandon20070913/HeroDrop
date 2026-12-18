/**
 * Modal creates popup which on mobile layout fills the entire visible page.
 *
 * Example:
 * <Parent>
 *   <Modal id="UniqueIdForThisModal" isOpen={this.state.modalIsOpen} onClose={handleClose}>
 *     <FormX />
 *   </Modal>
 * </Parent>
 */
import React, { Component } from 'react';
import ReactDOM from 'react-dom';
import classNames from 'classnames';
import { FormattedMessage, injectIntl } from '../../util/reactIntl';
import { Button, IconClose } from '../../components';

import css from './Modal.module.css';

const KEY_ESCAPE = 'Escape';
const PAGE_ROOT_ID = 'root';
const PORTAL_ROOT_ID = 'portal-root';

class Portal extends React.Component {
  constructor(props) {
    super(props);
    this.el = document.createElement('div');
  }

  componentDidMount() {
    // The portal element is inserted in the DOM tree after
    // the Modal's children are mounted, meaning that children
    // will be mounted on a detached DOM node. If a child
    // component requires to be attached to the DOM tree
    // immediately when mounted, for example to measure a
    // DOM node, or uses 'autoFocus' in a descendant, add
    // state to Modal and only render the children when Modal
    // is inserted in the DOM tree.
    this.props.portalRoot.appendChild(this.el);
  }

  componentWillUnmount() {
    this.props.portalRoot.removeChild(this.el);
  }

  render() {
    return ReactDOM.createPortal(this.props.children, this.el);
  }
}

// User friction #13: tablet width (customMediaQueries.css --viewportMedium)
const OUTSIDE_TAP_MIN_WIDTH = 768;

// Screen readers name an open popup after its title: the first heading, or the line styled as
// the popup's title (built class names keep "modalTitle" / "modalHeading", e.g.
// ShipModal_modalTitle__x1y2z). A popup without one gets the ariaLabel prop or "Pop-up window".
// Only that exact class name counts, not a box around the title (modalHeadingWrapper).
const TITLE_CANDIDATES = 'h1, h2, h3, h4, [class*="modalTitle"], [class*="modalHeading"]';
const TITLE_CLASS = /(^|_)(modalTitle|modalHeading)(__|$)/;
const isTitle = el =>
  /^H[1-4]$/.test(el.tagName) || Array.from(el.classList).some(c => TITLE_CLASS.test(c));
const titleIn = container =>
  Array.from(container.querySelectorAll(TITLE_CANDIDATES)).find(
    el => isTitle(el) && el.textContent.trim()
  );

// What the Tab key can stop on inside an open popup
const TABBABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'summary',
  '[contenteditable="true"]',
  '[tabindex]',
].join(', ');

const isShown = el =>
  el.getClientRects().length > 0 && window.getComputedStyle(el).visibility !== 'hidden';

// Radio buttons in one group are a single Tab stop: the checked one, or the first.
const isRadioTabStop = (el, container) => {
  if (el.type !== 'radio' || !el.name) {
    return true;
  }
  const group = Array.from(container.querySelectorAll('input[type="radio"]')).filter(
    r => r.name === el.name && !r.disabled
  );
  const checked = group.find(r => r.checked);
  return el === (checked || group[0]);
};

const tabStopsIn = container =>
  Array.from(container.querySelectorAll(TABBABLE_SELECTOR)).filter(
    el => el.tabIndex >= 0 && !el.closest('[inert]') && isShown(el) && isRadioTabStop(el, container)
  );

let titleIdCounter = 0;

/**
 * Modal
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.scrollLayerClassName overwrite components own css.scrollLayer
 * @param {string?} props.containerClassName overwrite components own css.container
 * @param {string?} props.contentClassName overwrite components own css.content
 * @param {string?} props.isClosedClassName overwrite components own css.isClosed
 * @param {string?} props.ariaLabel name screen readers give the popup, when it has no title
 * @param {ReactNode} props.closeButtonMessage
 * @param {Object} props.lightCloseButton use lighter close button styles
 * @param {string} props.id
 * @param {Object} props.intl
 * @param {boolean} props.isOpen
 * @param {Function} props.onClose
 * @param {Function} props.onManageDisableScrolling
 * @param {boolean} props.usePortal
 * @returns {JSX.Element} Modal element
 */
export class ModalComponent extends Component {
  constructor(props) {
    super(props);
    this.handleBodyKeyUp = this.handleBodyKeyUp.bind(this);
    this.handleClose = this.handleClose.bind(this);
    this.handleResize = this.handleResize.bind(this);
    this.handleOutsidePress = this.handleOutsidePress.bind(this);
    this.handleOutsideClick = this.handleOutsideClick.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.pressStartedOutside = false;

    this.refDiv = React.createRef();
    this.vh = null;
    // The button or link that had focus when the popup opened, to give focus back on close
    this.opener = null;

    this.state = {
      portalRoot: null,
    };
  }

  componentDidMount() {
    const { id, isOpen, onManageDisableScrolling, usePortal } = this.props;
    onManageDisableScrolling(id, isOpen);
    if (usePortal && isOpen) {
      document.getElementById(PAGE_ROOT_ID)?.setAttribute('inert', '');
    }
    window.document.body.addEventListener('keyup', this.handleBodyKeyUp);

    // A hack to update container height for mobile Safari,
    // when resizing happens due to scroll.
    // css.isOpenInPortal has "height: calc(var(--vh, 1vh) * 100)"
    this.vh = window.innerHeight * 0.01;
    window.document.documentElement.style.setProperty('--vh', `${this.vh}px`);
    window.addEventListener('resize', this.handleResize);

    this.setState({
      portalRoot: document.getElementById(PORTAL_ROOT_ID),
    });
    this.nameAfterTitle();
  }

  componentDidUpdate(prevProps, prevState) {
    const { id, isOpen, onManageDisableScrolling, focusElementId } = prevProps;
    if (this.props.isOpen !== isOpen) {
      onManageDisableScrolling(id, this.props.isOpen);

      // Because we are using portal,
      // we need to set the focus inside Modal manually
      if (this.props.isOpen && this.props.usePortal) {
        this.rememberOpener();
        this.refDiv.current?.focus();
        document.getElementById(PAGE_ROOT_ID)?.setAttribute('inert', '');
      } else if (this.props.isOpen) {
        // Opened in place (the search filters on a phone): focus moves into the popup too
        this.rememberOpener();
        this.focusInside();
      } else if (this.props.usePortal || prevProps.usePortal) {
        document.getElementById(PAGE_ROOT_ID)?.removeAttribute('inert');
        if (focusElementId) {
          document.getElementById(focusElementId)?.focus();
        } else {
          this.giveFocusBack();
        }
      } else {
        this.giveFocusBack();
      }
    } else if (
      this.props.isOpen &&
      this.props.usePortal &&
      !prevState?.portalRoot &&
      this.state.portalRoot
    ) {
      // Open from the start: the portal is only drawn after the first mount
      this.rememberOpener();
      this.focusInside();
    }
    this.nameAfterTitle();
  }

  componentWillUnmount() {
    const { id, isOpen, onManageDisableScrolling, focusElementId } = this.props;
    window.document.body.removeEventListener('keyup', this.handleBodyKeyUp);
    window.document.body.removeEventListener('resize', this.handleResize);
    onManageDisableScrolling(id, false);
    document.getElementById(PAGE_ROOT_ID)?.removeAttribute('inert');
    if (focusElementId) {
      document.getElementById(focusElementId)?.focus();
    } else if (isOpen) {
      this.giveFocusBack();
    }
  }

  rememberOpener() {
    const active = document.activeElement;
    const insideThisPopup = this.refDiv.current?.contains(active);
    this.opener = active && active !== document.body && !insideThisPopup ? active : null;
  }

  focusInside() {
    const container = this.refDiv.current;
    if (container && !container.contains(document.activeElement)) {
      container.focus();
    }
  }

  // Focus goes back to what opened the popup, unless something else has taken it since
  // (another popup that opened as this one closed, for example).
  giveFocusBack() {
    const opener = this.opener;
    this.opener = null;
    if (!opener || !opener.isConnected) {
      return;
    }
    const active = document.activeElement;
    const focusIsLost =
      !active || active === document.body || !!this.refDiv.current?.contains(active);
    if (focusIsLost) {
      opener.focus({ preventScroll: true });
    }
  }

  nameAfterTitle() {
    const container = this.refDiv.current;
    if (!container) {
      return;
    }
    const title = this.props.isOpen && !this.props.ariaLabel ? titleIn(container) : null;
    if (title) {
      if (!title.id) {
        titleIdCounter += 1;
        title.id = `modal-title-${titleIdCounter}`;
      }
      container.setAttribute('aria-labelledby', title.id);
    } else {
      container.removeAttribute('aria-labelledby');
    }
  }

  // Tab and Shift+Tab go round inside the open popup instead of leaving it for the page behind.
  handleKeyDown(event) {
    const container = this.refDiv.current;
    if (event.key !== 'Tab' || event.defaultPrevented || !this.props.isOpen || !container) {
      return;
    }
    const active = document.activeElement;
    if (active !== container && !container.contains(active)) {
      // A popup opened from inside this one handles its own Tab key
      return;
    }
    const stops = tabStopsIn(container);
    if (stops.length === 0) {
      event.preventDefault();
      container.focus();
      return;
    }
    // Measured from where focus is, so a focused title (tabindex -1) at the end counts too
    const hasStop = position =>
      stops.some(el => el !== active && active.compareDocumentPosition(el) & position);
    if (event.shiftKey && !hasStop(Node.DOCUMENT_POSITION_PRECEDING)) {
      event.preventDefault();
      stops[stops.length - 1].focus();
    } else if (!event.shiftKey && !hasStop(Node.DOCUMENT_POSITION_FOLLOWING)) {
      event.preventDefault();
      stops[0].focus();
    }
  }

  handleBodyKeyUp(event) {
    const { isOpen } = this.props;
    if (event.key === KEY_ESCAPE && isOpen) {
      this.handleClose(event);
    }
  }

  handleClose(event) {
    const { id, onClose, onManageDisableScrolling } = this.props;
    onManageDisableScrolling(id, false);
    document.getElementById(PAGE_ROOT_ID)?.removeAttribute('inert');
    onClose(event);
  }

  // User friction #13: from tablet width up, a tap or click on the dimmed page around the popup
  // closes it, as Escape does. (On a phone the popup fills the screen: its white edges are not
  // "outside".) Only when the press both starts and ends outside the popup, so selecting text
  // inside it and letting go outside doesn't close it. A popup with fields to fill in stays open,
  // so nothing typed is lost: its close button and Escape still close it.
  handleOutsidePress(event) {
    const isWide = typeof window !== 'undefined' && window.innerWidth >= OUTSIDE_TAP_MIN_WIDTH;
    this.pressStartedOutside =
      isWide && !!this.props.isOpen && event.target === event.currentTarget;
  }

  handleOutsideClick(event) {
    const startedOutside = this.pressStartedOutside;
    this.pressStartedOutside = false;
    if (!startedOutside || !this.props.isOpen || event.target !== event.currentTarget) {
      return;
    }
    const hasFields = !!event.currentTarget.querySelector?.(
      'input:not([type="hidden"]), textarea, select'
    );
    if (!hasFields) {
      this.handleClose(event);
    }
  }

  handleResize() {
    this.vh = window.innerHeight * 0.01;
    window.document.documentElement.style.setProperty('--vh', `${this.vh}px`);
  }

  render() {
    const {
      children,
      className,
      scrollLayerClassName,
      closeButtonMessage,
      containerClassName,
      contentClassName,
      lightCloseButton,
      intl,
      ariaLabel,
      isClosedClassName = css.isClosed,
      isOpen,
      usePortal,
    } = this.props;

    const closeModalMessage = intl.formatMessage({ id: 'Modal.closeModal' });
    const closeMessage = closeButtonMessage || intl.formatMessage({ id: 'Modal.close' });
    const closeButtonClasses = classNames(css.close, {
      [css.closeLight]: lightCloseButton,
    });
    // Screen readers heard "Close modal, navigation" and "Close Close, button, expanded" here.
    // The button now has one name (the word it shows) and the wrapper is a plain box.
    const closeBtn = isOpen ? (
      <div>
        <Button
          onClick={this.handleClose}
          rootClassName={closeButtonClasses}
          title={closeModalMessage}
          aria-label={typeof closeMessage === 'string' ? closeMessage : undefined}
        >
          <span className={css.closeText}>{closeMessage}</span>
          <IconClose rootClassName={css.closeIcon} ariaLabel={closeMessage} />
        </Button>
      </div>
    ) : null;

    // Modal uses given styles to wrap child components.
    // If props doesn't contain isClosedClassName, styles default to css.isClosed
    // This makes it possible to create ModalInMobile on top of Modal where style modes are:
    // visible, hidden, or none (ModalInMobile's children are always visible on desktop layout.)
    const isOpenClass = usePortal ? css.isOpenInPortal : css.isOpenInPlace;
    const modalClass = isOpen ? isOpenClass : isClosedClassName;
    const classes = classNames(modalClass, className);
    const scrollLayerClasses = scrollLayerClassName || css.scrollLayer;
    const containerClasses = containerClassName || css.container;
    const portalRoot = this.state.portalRoot;

    // If you want to use Portal https://reactjs.org/docs/portals.html
    // you need to use 'userPortal' flag.
    // ModalInMobile component needs to use the old Modal without the portal
    // because it's relying that the content is rendered inside
    // the DOM hierarchy of the parent component unlike Modal inside Portal.

    const outsideTap = {
      onMouseDown: this.handleOutsidePress,
      onClick: this.handleOutsideClick,
    };

    // An open popup is a dialog to screen readers, named after its title (see nameAfterTitle).
    // Closed, it has no role: ModalInMobile's content then sits in the page on a computer.
    const dialogProps = isOpen
      ? {
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': ariaLabel || intl.formatMessage({ id: 'Modal.dialogLabel' }),
          onKeyDown: this.handleKeyDown,
        }
      : {};

    return !usePortal ? (
      <div className={classes}>
        <div className={scrollLayerClasses} {...outsideTap}>
          <div
            className={isOpen ? classNames(containerClasses, css.focusedDiv) : containerClasses}
            ref={this.refDiv}
            tabIndex={isOpen ? '-1' : undefined}
            {...dialogProps}
          >
            {closeBtn}
            <div className={classNames(contentClassName || css.content)}>{children}</div>
          </div>
        </div>
      </div>
    ) : portalRoot ? (
      <Portal portalRoot={portalRoot}>
        <div className={classes}>
          <div className={scrollLayerClasses} {...outsideTap}>
            <div
              className={classNames(containerClasses, css.focusedDiv)}
              ref={this.refDiv}
              tabIndex="-1"
              {...dialogProps}
            >
              {closeBtn}
              <div className={classNames(contentClassName || css.content)}>{children}</div>
            </div>
          </div>
        </div>
      </Portal>
    ) : null;
  }
}

export default injectIntl(ModalComponent);
