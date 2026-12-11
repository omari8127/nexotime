/**
 * Can anyone create a company account by themselves? Closed while the owner registers each company
 * from their panel. To open it again: set this to true AND run in Supabase
 *   grant execute on function public.create_company_and_owner(text, text, text) to authenticated;
 */
export const PUBLIC_SIGNUP: boolean = false
