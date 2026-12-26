#!/usr/bin/env python3
"""Integration check for guest-to-account synchronization, using mocked Firebase modules."""
from playwright.sync_api import sync_playwright
import json

BASE = 'http://127.0.0.1:4173/'
APP = '''export function initializeApp(){return {}}; export function getApp(){return {}};'''
AUTH = '''
const auth = window.__mockAuth ||= {currentUser:{uid:'user-a',email:'test@example.com',providerData:[]}};
export function getAuth(){return auth}
export function onAuthStateChanged(a, cb){ setTimeout(()=>cb(a.currentUser), 20); return ()=>{} }
export class GoogleAuthProvider{}; export class FacebookAuthProvider{};
export const signInWithPopup=async()=>{}, signOut=async()=>{}, createUserWithEmailAndPassword=async()=>({user:auth.currentUser}), signInWithEmailAndPassword=async()=>{}, sendPasswordResetEmail=async()=>{}, sendEmailVerification=async()=>{}, updateProfile=async()=>{}, reauthenticateWithCredential=async()=>{}, updatePassword=async()=>{};
export class EmailAuthProvider { static credential(){return {}} }
'''
FS = '''
export const getFirestore=()=>({}); export const doc=(db,...parts)=>({parts});
export const serverTimestamp=()=>Date.now(); export const setDoc=async()=>{}; export const deleteDoc=async()=>{};
export function onSnapshot(ref,cb){ setTimeout(()=>cb({metadata:{fromCache:false,hasPendingWrites:false},exists:()=>!!window.__mockRemote,data:()=>window.__mockRemote}),50);return ()=>{} }
export async function getDocFromServer(){return {exists:()=>!!window.__mockRemote,data:()=>window.__mockRemote}}
export async function runTransaction(db, fn){
 const tx={get:async()=>({exists:()=>!!window.__mockRemote,data:()=>window.__mockRemote}),set:(ref,data)=>{window.__mockSaved = data; window.__mockRemote=data}};
 return fn(tx);
}
'''
MSG = '''export const getMessaging=()=>({}),getToken=async()=>'',onMessage=()=>()=>{},isSupported=async()=>false;'''

def run(remote, choose_account):
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
        context = browser.new_context(accept_downloads=True)
        def route(r):
            url = r.request.url
            if 'firebase-app.js' in url: script = APP
            elif 'firebase-auth.js' in url: script = AUTH
            elif 'firebase-firestore.js' in url: script = FS
            elif 'firebase-messaging.js' in url: script = MSG
            else: return r.abort()
            r.fulfill(status=200, content_type='application/javascript', body=script, headers={'Access-Control-Allow-Origin':'*'})
        context.route('https://www.gstatic.com/firebasejs/**', route)
        context.route('https://fonts.googleapis.com/**', lambda r:r.abort())
        context.route('https://fonts.gstatic.com/**', lambda r:r.abort())
        guest = {'v':1,'subs':[{'name':'Guest subject','color':'#1f6bd6','lecs':[{'title':'Guest lecture'}]}], 'tasks':[{'id':11,'text':'Guest task'}]}
        context.add_init_script("""(() => {
          localStorage.setItem('studyos_guest','1'); localStorage.setItem('studyos_guide','1');
          localStorage.setItem('studyos_s2', %s);
          window.__mockRemote = %s;
        })()""" % (json.dumps(json.dumps(guest)), json.dumps(remote)))
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda dialog: dialog.accept() if choose_account else dialog.dismiss())
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_timeout(2700)
        subject = page.evaluate('S.subs[0]?.name')
        task = page.evaluate('S.tasks[0]?.text')
        saved = page.evaluate('window.__mockSaved || null')
        assert not errors, errors
        if remote is None:
            assert subject == 'Guest subject', subject
            assert task == 'Guest task', task
            assert saved and json.loads(saved['data'])['tasks'][0]['text'] == 'Guest task', saved
        elif choose_account:
            assert subject == 'Account subject', subject
            assert task == 'Account task', task
        else:
            assert subject == 'Guest subject', subject
            assert task == 'Guest task', task
            assert saved and json.loads(saved['data'])['tasks'][0]['text'] == 'Guest task', saved
        browser.close()

remote_state = {'v':1,'subs':[{'name':'Account subject','color':'#1f6bd6','lecs':[{'title':'Account lecture'}]}], 'tasks':[{'id':22,'text':'Account task'}]}
remote = {'data':json.dumps(remote_state),'rev':3}
run(None, True)
run(remote, True)
run(remote, False)
print('PASS guest-to-new-account and both guest/account conflict choices using mocked Firebase')
