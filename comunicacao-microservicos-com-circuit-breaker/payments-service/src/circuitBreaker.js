const STATES = {
  CLOSED: 'CLOSED',
  OPEN: 'OPEN',
  HALF_OPEN: 'HALF_OPEN',
};

class CircuitBreaker {
  constructor(name, options = {}) {
    this.name = name;
    this.failureThreshold = options.failureThreshold || 3;
    this.successThreshold = options.successThreshold || 2;
    this.timeoutMs = options.timeoutMs || 15000;
    this.onTransition = options.onTransition || null;

    this.state = STATES.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.nextAttemptAt = null;

    console.log(`[CircuitBreaker:${this.name}] Initialized — failureThreshold: ${this.failureThreshold}, timeoutMs: ${this.timeoutMs}`);
  }

  async execute(fn) {
    if (this.state === STATES.OPEN) {
      const remaining = this.nextAttemptAt - Date.now();
      if (remaining > 0) {
        throw new Error(`CIRCUIT_OPEN — próxima tentativa em ${Math.ceil(remaining / 1000)}s`);
      }
      this._transition(STATES.HALF_OPEN);
    }

    try {
      const result = await fn();
      this._onSuccess();
      return result;
    } catch (err) {
      if (!err.message.startsWith('CIRCUIT_OPEN')) this._onFailure();
      throw err;
    }
  }

  _onSuccess() {
    this.failureCount = 0;
    if (this.state === STATES.HALF_OPEN) {
      this.successCount++;
      if (this.successCount >= this.successThreshold) {
        this.successCount = 0;
        this._transition(STATES.CLOSED);
      }
    }
  }

  _onFailure() {
    this.failureCount++;
    if (this.state === STATES.HALF_OPEN || this.failureCount >= this.failureThreshold) {
      this.successCount = 0;
      this.nextAttemptAt = Date.now() + this.timeoutMs;
      this._transition(STATES.OPEN);
    }
  }

  _transition(newState) {
    const prev = this.state;
    this.state = newState;
    if (this.onTransition) this.onTransition(prev, newState);
    const suffix = newState === STATES.OPEN
      ? ` — aguardando ate ${new Date(this.nextAttemptAt).toISOString()}`
      : '';
    console.log(`\n[CircuitBreaker:${this.name}] *** ${prev} -> ${newState}${suffix} ***\n`);
  }

  getStatus() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      nextAttemptAt: this.nextAttemptAt ? new Date(this.nextAttemptAt).toISOString() : null,
    };
  }
}

module.exports = { CircuitBreaker, STATES };
