// Janitor's shared presentation animations used by authored inline styles.
// These fixed definitions do not import a page stylesheet into the extension.
export const janitorAnimations=`
@keyframes jump{0%{transform:translateY(0)}50%{transform:translateY(-10px)}to{transform:translateY(0)}}
@keyframes dot{0%{transform:scale(.8)}50%{transform:scale(1.1)}to{transform:scale(.8)}}
@keyframes shine{0%{transform:translate(-100%)}to{transform:translate(100%)}}
@keyframes custom-flicker{0%{opacity:1}80%{opacity:.8}to{opacity:1}}
@keyframes custom-light-off{0%{opacity:1}80%{opacity:0}}
`;
