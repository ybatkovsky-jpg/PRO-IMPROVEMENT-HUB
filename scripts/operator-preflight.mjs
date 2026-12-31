export function verifyOperatorTarget(target, env) {
  const database = target?.database;
  if (!database || env.HUB_OPERATOR_CONFIRM_DB !== database ||
      env.HUB_OPERATOR_CONFIRM !== `PRO-IMPROVEMENT-HUB:${database}` ||
      target.superuser !== false || target.recovery !== false || target.can_execute !== true) {
    throw Error("Operator target refused: verify database name, role privileges, primary status and explicit confirmation");
  }
  return true;
}
