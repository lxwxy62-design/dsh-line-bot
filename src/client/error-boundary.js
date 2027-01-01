import * as React from "react";

const h = React.createElement;

export class SettingsErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    try {
      this.props.onError?.(error, info);
    } catch {
      // Never propagate error logging failures inside the boundary.
    }
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    return h(
      "div",
      { className: "sjr-page" },
      h(
        "div",
        { className: "sjr-error", role: "alert" },
        "设置页面暂时无法显示。请重新打开页面。",
      ),
      h(
        "button",
        {
          type: "button",
          className: "sjr-button",
          onClick: () => this.setState({ failed: false }),
        },
        "重试",
      ),
    );
  }
}

export class SidebarMarkBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    try {
      this.props.onError?.(error, info);
    } catch {
      // Sidebar marks degrade silently on error so host session tree stays intact.
    }
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
