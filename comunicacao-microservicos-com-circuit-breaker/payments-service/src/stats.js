const state = {
  received: 0,
  approved: 0,
  failed: 0,
  requeued: 0,
  circuitTransitions: [],
};

const ops = {
  incReceived: () => state.received++,
  incApproved: () => state.approved++,
  incFailed:   () => state.failed++,
  incRequeued: () => state.requeued++,
  recordTransition(from, to) {
    state.circuitTransitions.push({ from, to, at: new Date().toISOString() });
  },
  snapshot() {
    return {
      received: state.received,
      approved: state.approved,
      failed:   state.failed,
      requeued: state.requeued,
      circuitTransitions: [...state.circuitTransitions],
    };
  },
};

module.exports = ops;
