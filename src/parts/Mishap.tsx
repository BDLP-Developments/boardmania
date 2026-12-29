import { Component, type ReactNode } from 'react';

/** If drawing the page goes wrong, React takes all of it away. This says so, with a way back, instead of leaving it blank. */
export class Mishap extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError = () => ({ failed: true });

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main id="mishap" className="oops">
        <h1>Something went wrong</h1>
        <p>The games you saved are safe. Load the page again to carry on.</p>
        <button className="button" type="button" onClick={() => location.reload()}>Load the page again</button>
      </main>
    );
  }
}
