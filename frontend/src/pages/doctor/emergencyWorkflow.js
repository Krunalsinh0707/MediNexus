const NEXT = Object.freeze({
  REQUESTED: ['ACKNOWLEDGED', 'ASSIGNED'],
  ACKNOWLEDGED: ['ASSIGNED', 'IN_REVIEW'],
  ASSIGNED: ['IN_REVIEW'],
  IN_REVIEW: ['IN_TREATMENT'],
  IN_TREATMENT: ['RESOLVED'],
});

export function emergencyActions(status, canAssign) {
  return (NEXT[status] || []).filter(next => next !== 'ASSIGNED' || canAssign);
}
