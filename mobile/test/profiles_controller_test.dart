import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:terminal_ssh_mobile/models/server_profile.dart';
import 'package:terminal_ssh_mobile/services/profile_service.dart';
import 'package:terminal_ssh_mobile/services/profiles_controller.dart';
import 'package:terminal_ssh_mobile/services/ssh_connector.dart';

class _FakeProfileService implements ProfileService {
  bool failDelete = false;

  @override
  Future<void> deleteProfile(ServerProfile profile) async {
    if (failDelete) throw Exception('ağ hatası');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ServerProfile _profile(String id, String host, {int port = 22}) => ServerProfile(
      id: id,
      name: id,
      host: host,
      port: port,
      username: 'root',
      authType: 'password',
      savePassword: false,
      savePassphrase: false,
      hasSavedPassword: false,
      hasSavedPassphrase: false,
      hasSavedPrivateKey: false,
    );

void main() {
  final knownHosts = KnownHostsStore.instance;
  late _FakeProfileService service;
  late ProfilesController controller;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    await knownHosts.save('ornek-sunucu', 22, 'SHA256:old');
    await knownHosts.save('ornek-sunucu', 2222, 'SHA256:other-port');
    service = _FakeProfileService();
    controller = ProfilesController(service);
  });

  test('silinen sunucunun parmak izini de siler', () async {
    final server = _profile('a', 'Ornek-Sunucu');
    controller.profiles = [server, _profile('b', 'ornek-sunucu', port: 2222)];

    await controller.remove(server);

    expect(await knownHosts.get('ornek-sunucu', 22), isNull);
    expect(await knownHosts.get('ornek-sunucu', 2222), 'SHA256:other-port');
  });

  test('aynı adresi kullanan başka kayıt varken parmak izini korur', () async {
    final first = _profile('a', 'ornek-sunucu');
    final second = _profile('b', 'ORNEK-SUNUCU');
    controller.profiles = [first, second];

    await controller.remove(first);
    expect(await knownHosts.get('ornek-sunucu', 22), 'SHA256:old');

    await controller.remove(second);
    expect(await knownHosts.get('ornek-sunucu', 22), isNull);
  });

  test('silme başarısızsa parmak izini korur', () async {
    final server = _profile('a', 'ornek-sunucu');
    controller.profiles = [server];
    service.failDelete = true;

    await expectLater(controller.remove(server), throwsException);

    expect(await knownHosts.get('ornek-sunucu', 22), 'SHA256:old');
  });
}
