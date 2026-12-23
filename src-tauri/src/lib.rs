// Skärmen ska vara tänd medan man flyger: den som styr med lutning rör inte skärmen.
#[tauri::command]
fn keep_awake(on: bool) {
  #[cfg(target_os = "ios")]
  if let Some(mtm) = objc2::MainThreadMarker::new() {
    objc2_ui_kit::UIApplication::sharedApplication(mtm).setIdleTimerDisabled(on);
  }
  #[cfg(not(target_os = "ios"))]
  let _ = on;
}

// Telefonens värmeläge enligt iOS: 0 normal, 1 varm, 2 het, 3 kritisk. -1 på andra system.
#[tauri::command]
fn thermal() -> i64 {
  #[cfg(target_os = "ios")]
  {
    objc2_foundation::NSProcessInfo::processInfo().thermalState().0 as i64
  }
  #[cfg(not(target_os = "ios"))]
  {
    -1
  }
}

// Strömsparläget sänker telefonens fart. Bara mätbygget frågar.
#[tauri::command]
fn low_power() -> bool {
  #[cfg(target_os = "ios")]
  {
    objc2_foundation::NSProcessInfo::processInfo().isLowPowerModeEnabled()
  }
  #[cfg(not(target_os = "ios"))]
  {
    false
  }
}

// Styrning genom lutning: webbvyn frågar annars själv om rörelsesensorn, med en ruta som visar
// appens interna adress (tauri://localhost). Spelaren har redan valt lutning i inställningarna,
// så appen svarar ja. wry saknar metoden, därför läggs den till på dess ombud här.
#[cfg(target_os = "ios")]
mod motion {
  use objc2::{ffi, msg_send, rc::Retained, runtime::{AnyObject, Imp, Sel}, sel};

  unsafe extern "C-unwind" fn grant(
    _this: *mut AnyObject, _cmd: Sel, _view: *mut AnyObject, _origin: *mut AnyObject, _frame: *mut AnyObject,
    answer: &block2::Block<dyn Fn(isize)>,
  ) {
    answer.call((1,)); // WKPermissionDecisionGrant
  }

  /// webview: appens WKWebView, på huvudtråden.
  pub unsafe fn install(webview: *mut AnyObject) -> bool {
    let Some(delegate): Option<Retained<AnyObject>> = msg_send![webview, UIDelegate] else { return false };
    let name = sel!(webView:requestDeviceOrientationAndMotionPermissionForOrigin:initiatedByFrame:decisionHandler:);
    let imp: Imp = std::mem::transmute(
      grant as unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, *mut AnyObject, *mut AnyObject, &block2::Block<dyn Fn(isize)>),
    );
    let class = (delegate.class() as *const objc2::runtime::AnyClass).cast_mut();
    let added = ffi::class_addMethod(class, name, imp, c"v@:@@@@?".as_ptr());
    // WebKit läser vilka metoder ombudet har när det sätts, så det sätts om
    let none: Option<&AnyObject> = None;
    let _: () = msg_send![webview, setUIDelegate: none];
    let _: () = msg_send![webview, setUIDelegate: &*delegate];
    added.as_bool()
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![keep_awake, thermal, low_power])
    .setup(|_app| {
      #[cfg(target_os = "ios")]
      if let Some(w) = tauri::Manager::get_webview_window(_app, "main") {
        w.with_webview(|v| {
          let ok = unsafe { motion::install(v.inner().cast()) };
          if !ok { eprintln!("Rörelsesensorn: ombudet kunde inte utökas"); }
        })?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("Vidvinge kunde inte starta");
}
