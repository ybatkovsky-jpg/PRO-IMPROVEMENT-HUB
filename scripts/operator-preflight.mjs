export function verifyOperatorTarget(target, env) {
  const database = target?.database;
  if (!database || env.HUB_OPERATOR_CONFIRM_DB !== database ||
      env.HUB_OPERATOR_CONFIRM !== `PRO-IMPROVEMENT-HUB:${database}` ||
      target.superuser !== false || target.recovery !== false || target.can_execute !== true) {
    throw Error("Operator target refused: verify database name, role privileges, primary status and explicit confirmation");
  }
  return true;
}

export async function assertIssueAccessTarget(db, env) {
  const [target] = await db`SELECT current_database() AS database, r.rolsuper AS superuser,
    pg_is_in_recovery() AS recovery,
    (has_table_privilege(current_user,'hub_operator_event','INSERT')
     AND has_table_privilege(current_user,'hub_organization','INSERT')
     AND has_table_privilege(current_user,'hub_account','INSERT,UPDATE')
     AND has_table_privilege(current_user,'hub_membership','INSERT')
     AND has_table_privilege(current_user,'hub_activation','INSERT,DELETE')) AS can_execute
    FROM pg_roles r WHERE r.rolname=current_user`;
  return verifyOperatorTarget(target,env);
}

export async function assertRotateMfaTarget(db, env) {
  const [target] = await db`SELECT current_database() AS database, r.rolsuper AS superuser,
    pg_is_in_recovery() AS recovery,
    (has_table_privilege(current_user,'hub_operator_event','INSERT')
     AND has_table_privilege(current_user,'hub_account','UPDATE')
     AND has_table_privilege(current_user,'hub_activation','UPDATE')
     AND has_table_privilege(current_user,'hub_session','DELETE')) AS can_execute
    FROM pg_roles r WHERE r.rolname=current_user`;
  return verifyOperatorTarget(target,env);
}

export async function assertRetentionTarget(db, env) {
  const [target] = await db`SELECT current_database() AS database, r.rolsuper AS superuser,
    pg_is_in_recovery() AS recovery,
    (pg_has_role(current_user,'hub_retention_operator','member')
     AND has_table_privilege(current_user,'hub_source_window','SELECT,DELETE')
     AND has_table_privilege(current_user,'hub_request_window','SELECT,DELETE')
     AND has_table_privilege(current_user,'hub_denial','SELECT,DELETE')
     AND NOT has_table_privilege(current_user,'hub_account','DELETE')
     AND NOT has_table_privilege(current_user,'hub_owner_event','DELETE')
     AND NOT has_table_privilege(current_user,'hub_operator_event','DELETE')) AS can_execute
    FROM pg_roles r WHERE r.rolname=current_user`;
  return verifyOperatorTarget(target,env);
}
