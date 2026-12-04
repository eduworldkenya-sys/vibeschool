// Compose after the existing V3 shell bindings. Preserve the approved HTML file.
export function bindV3AdultVerificationShell(source:string):string{
 const anchor="applyTheme();if(restoreSignInReturn())return;go('home');"
 if(source.split(anchor).length!==2)throw new Error('Unexpected V3 adult verification anchor')
 const binding=";const v3AdultBaseSettings=settings;settings=function(){const html=v3AdultBaseSettings();return html.replace(/<\\/div>$/,()=>'<section class=\"p-card\" style=\"margin:12px 0;padding:16px\"><a href=\"/onlineteacherv3/adult-verification\">Adult account verification</a></section>'+ (user?'<section class=\"p-card\" style=\"margin:12px 0;padding:16px\">'+B('Sign out','logout','logout','danger')+'</section>':'')+'</div>');};\n"
 return source.replace(anchor,()=>binding+anchor)
}
