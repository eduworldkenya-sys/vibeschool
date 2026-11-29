import type {ReactNode} from 'react'
import styles from './VibeChat.module.css'

/** Presentation only. Each caller supplies authorized data and existing actions. */
export default function VibeChatMessageBubble({mine,children}:{mine:boolean;children:ReactNode}){
  return <div className={styles.bubble+(mine?' '+styles.mine:'')} data-direction={mine?'outgoing':'incoming'}>{children}</div>
}
