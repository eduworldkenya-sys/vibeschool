// Preserve the approved V3 HTML. The legacy binding export remains for existing composition callers.
export function bindV3AdultVerificationShell(source:string):string{
 const anchor="applyTheme();if(restoreSignInReturn())return;go('home');"
 if(source.split(anchor).length!==2)throw new Error('Unexpected V3 account settings anchor')
 const binding=";const v3AccountSettingsBase=settings;settings=function(){const html=v3AccountSettingsBase();if(!user)return html;return html.replace(/<\\/div>$/,()=>'<section class=\"p-card\" style=\"margin:12px 0;padding:16px\">'+B('Sign out','logout','logout','danger')+'</section></div>');};\n"
 return source.replace(anchor,()=>binding+anchor)
}
