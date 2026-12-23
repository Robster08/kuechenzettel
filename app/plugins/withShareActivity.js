const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

/**
 * Nimmt Geteiltes in einer eigenen, unsichtbaren Activity entgegen und reicht es an die
 * MainActivity weiter.
 *
 * Grund: Manche Apps (Kaufland) starten das Ziel mit `startActivityForResult`. Android legt die
 * MainActivity dann trotz `singleTask` in den Task der anderen App, und expo-share-intent startet
 * sie von dort ein zweites Mal. Zwei Oberflächen in einem JS-Kontext teilen sich Navigation und
 * Sync: leerer Bildschirm oder Absturz.
 *
 * Muss in app.json VOR `expo-share-intent` stehen: Mods laufen in umgekehrter Reihenfolge, und
 * hier wird der Filter verschoben, den expo-share-intent an der MainActivity anlegt.
 */
const ACTIVITY = 'ShareActivity';
const SEND = 'android.intent.action.SEND';

const source = (packageName) => `package ${packageName}

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Parcelable
import android.util.Log

/** Erzeugt von plugins/withShareActivity.js – dort steht auch, warum es sie gibt. */
class ${ACTIVITY} : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (savedInstanceState == null && intent?.action == Intent.ACTION_SEND) forward(intent)
    finish()
  }

  /** Nur weitergeben, was die App auswertet: Text, Titel und Datei samt Leserecht. */
  private fun forward(shared: Intent) {
    try {
      val target = Intent(this, MainActivity::class.java).apply {
        action = Intent.ACTION_SEND
        type = shared.type
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        clipData = shared.clipData
        for (key in listOf(Intent.EXTRA_TEXT, Intent.EXTRA_TITLE)) {
          shared.getCharSequenceExtra(key)?.let { putExtra(key, it.toString()) }
        }
        @Suppress("DEPRECATION")
        val file = shared.getParcelableExtra<Parcelable>(Intent.EXTRA_STREAM) as? Uri
        file?.let { putExtra(Intent.EXTRA_STREAM, it) }
      }
      startActivity(target)
    } catch (e: RuntimeException) {
      // Kaputte Extras oder kein Leserecht: Eine fremde App darf uns damit nicht abstürzen lassen.
      Log.w("ShareActivity", "Geteiltes nicht angenommen: " + e.javaClass.simpleName)
    }
  }
}
`;

const withSource = (config) =>
  withDangerousMod(config, [
    'android',
    (mod) => {
      const packageName = AndroidConfig.Package.getPackage(mod);
      if (!packageName) throw new Error('withShareActivity: android.package fehlt');
      const dir = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/java',
        ...packageName.split('.'),
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${ACTIVITY}.kt`), source(packageName));
      return mod;
    },
  ]);

const withManifest = (config) =>
  withAndroidManifest(config, (mod) => {
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    const isSend = (filter) => filter.action?.some((a) => a.$['android:name'] === SEND);
    const filters = (main['intent-filter'] ?? []).filter(isSend);
    if (filters.length === 0) {
      throw new Error(
        'withShareActivity: kein SEND-Filter gefunden – steht es vor expo-share-intent?',
      );
    }
    main['intent-filter'] = main['intent-filter'].filter((filter) => !isSend(filter));
    application.activity = application.activity.filter(
      (a) => a.$['android:name'] !== `.${ACTIVITY}`,
    );
    application.activity.push({
      $: {
        'android:name': `.${ACTIVITY}`,
        'android:exported': 'true',
        'android:excludeFromRecents': 'true',
        'android:noHistory': 'true',
        'android:theme': '@android:style/Theme.NoDisplay',
      },
      'intent-filter': filters.slice(-1),
    });
    return mod;
  });

module.exports = (config) => withManifest(withSource(config));
