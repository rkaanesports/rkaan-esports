import 'dart:convert';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import 'admin_login_screen.dart';
import 'player_details_screen.dart';
import 'tournament_management_screen.dart';
import 'wallet_management_screen.dart';
import 'admin_withdrawal_management_screen.dart';
class AdminDashboardScreen extends StatefulWidget {
  const AdminDashboardScreen({super.key});

  @override
  State<AdminDashboardScreen> createState() =>
      _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends State<AdminDashboardScreen> {
  static const red = Color(0xFFE50914);
  static const background = Color(0xFF090909);
  static const card = Color(0xFF191919);

  int selectedTab = 0;

  final phoneController = TextEditingController();

  bool isSearching = false;
  String? searchError;

  List<QueryDocumentSnapshot<Map<String, dynamic>>> foundPlayers = [];
  List<QueryDocumentSnapshot<Map<String, dynamic>>> foundRegistrations = [];

  @override
  void dispose() {
    phoneController.dispose();
    super.dispose();
  }

  Future<void> logout() async {
    await FirebaseAuth.instance.signOut();

    if (!mounted) return;

    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const AdminLoginScreen()),
      (route) => false,
    );
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> collectionStream(
    String collection,
  ) {
    return FirebaseFirestore.instance.collection(collection).snapshots();
  }

  String normalizePhone(String value) {
    String digits = value.replaceAll(RegExp(r'[^0-9]'), '');

    if (digits.length == 12 && digits.startsWith('91')) {
      digits = digits.substring(2);
    }

    return digits;
  }

  String getPhone(Map<String, dynamic> data) {
    return data['phone']?.toString() ??
        data['mobile']?.toString() ??
        data['phoneNumber']?.toString() ??
        '';
  }
  
Future<void> searchPlayer() async {
  final searchValue = phoneController.text.trim();
  final phone = normalizePhone(searchValue);
  final isPhoneSearch = phone.length == 10;

  if (searchValue.isEmpty) {
    setState(() {
      searchError = 'Enter a mobile number or BGMI Character ID.';
      foundPlayers = [];
      foundRegistrations = [];
    });
    return;
  }

  setState(() {
    isSearching = true;
    searchError = null;
    foundPlayers = [];
    foundRegistrations = [];
  });

  try {
    final firestore = FirebaseFirestore.instance;

    final usersSnapshot = await firestore.collection('users').get();
    final registrationsSnapshot = await firestore
        .collection('tournament_registrations')
        .get();

    bool matchesPhone(Map<String, dynamic> data) {
      final values = [
        data['phone'],
        data['mobile'],
        data['phoneNumber'],
      ];

      return values.any((value) =>
          normalizePhone(value?.toString() ?? '') == phone);
    }

    bool matchesCharacterId(Map<String, dynamic> data) {
      final values = [
        data['bgmiCharacterId'],
        data['characterId'],
      ];

      return values.any((value) =>
          (value?.toString().trim().toLowerCase() ?? '') ==
          searchValue.toLowerCase());
    }

    final matchingRegistrations =
        registrationsSnapshot.docs.where((document) {
      final data = document.data();

      return isPhoneSearch
          ? matchesPhone(data)
          : matchesCharacterId(data);
    }).toList();

    final matchingUserIds = matchingRegistrations
        .map((document) =>
            document.data()['userId']?.toString() ?? '')
        .where((id) => id.isNotEmpty)
        .toSet();

    final matchingPlayers = usersSnapshot.docs.where((document) {
      final data = document.data();

      final directMatch = isPhoneSearch
          ? matchesPhone(data)
          : matchesCharacterId(data);

      return directMatch || matchingUserIds.contains(document.id);
    }).toList();

    final allMatchingUserIds =
        matchingPlayers.map((player) => player.id).toSet();

    final allMatchingRegistrations =
        registrationsSnapshot.docs.where((document) {
      final data = document.data();
      final userId = data['userId']?.toString() ?? '';

      final directMatch = isPhoneSearch
          ? matchesPhone(data)
          : matchesCharacterId(data);

      return directMatch || allMatchingUserIds.contains(userId);
    }).toList();

    if (!mounted) return;

    setState(() {
      foundPlayers = matchingPlayers;
      foundRegistrations = allMatchingRegistrations;
      isSearching = false;

      if (matchingPlayers.isEmpty &&
          allMatchingRegistrations.isEmpty) {
        searchError = isPhoneSearch
            ? 'No player found with this phone number.'
            : 'No player found with this BGMI Character ID.';
      } else if (matchingPlayers.isEmpty &&
          allMatchingRegistrations.isNotEmpty) {
        searchError =
            'Tournament registration found, but no matching player profile exists.';
      }
    });
  } catch (error) {
    if (!mounted) return;

    setState(() {
      isSearching = false;
      searchError = 'Search failed. Check Firestore rules and try again.';
    });
  }
}


  Future<void> editPlayer(
    QueryDocumentSnapshot<Map<String, dynamic>> player,
  ) async {
    final data = player.data();

    final nameController = TextEditingController(
      text: data['fullName']?.toString() ??
          data['name']?.toString() ??
          '',
    );
    final phoneEditController = TextEditingController(
      text: getPhone(data),
    );
    final emailController = TextEditingController(
      text: data['email']?.toString() ?? '',
    );
    final bgmiController = TextEditingController(
      text: data['bgmiUsername']?.toString() ?? '',
    );
    final characterController = TextEditingController(
      text: data['bgmiCharacterId']?.toString() ??
          data['characterId']?.toString() ??
          '',
    );

    final formKey = GlobalKey<FormState>();
    bool saving = false;

    await showDialog(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              backgroundColor: card,
              title: const Text(
                'EDIT PLAYER',
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w900,
                ),
              ),
              content: SizedBox(
                width: 420,
                child: SingleChildScrollView(
                  child: Form(
                    key: formKey,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        editField('Full Name', nameController),
                        editField(
                          'Phone Number',
                          phoneEditController,
                          keyboardType: TextInputType.phone,
                        ),
                        editField(
                          'Email Address',
                          emailController,
                          keyboardType: TextInputType.emailAddress,
                        ),
                        editField('BGMI Username', bgmiController),
                        editField('BGMI Character ID', characterController),
                      ],
                    ),
                  ),
                ),
              ),
              actions: [
                TextButton(
                  onPressed: saving
                      ? null
                      : () => Navigator.pop(dialogContext),
                  child: const Text(
                    'CANCEL',
                    style: TextStyle(color: Colors.white70),
                  ),
                ),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: red,
                    foregroundColor: Colors.white,
                  ),
                  onPressed: saving
                      ? null
                      : () async {
                          if (!formKey.currentState!.validate()) return;

                          final newPhone =
                              normalizePhone(phoneEditController.text);

                          if (newPhone.length != 10) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text(
                                  'Enter a valid 10-digit phone number.',
                                ),
                              ),
                            );
                            return;
                          }

                          setDialogState(() => saving = true);

                          try {
                            final firestore = FirebaseFirestore.instance;

                            await firestore
                                .collection('users')
                                .doc(player.id)
                                .update({
                              'fullName': nameController.text.trim(),
                              'phone': newPhone,
                              'email': emailController.text.trim(),
                              'bgmiUsername': bgmiController.text.trim(),
                              'bgmiCharacterId':
                                  characterController.text.trim(),
                              'updatedAt': FieldValue.serverTimestamp(),
                            });

                            if (!mounted) return;

                            Navigator.pop(dialogContext);

                            setState(() {
                              foundPlayers = foundPlayers.map((item) {
                                if (item.id == player.id) {
                                  return player;
                                }
                                return item;
                              }).toList();
                            });

                            ScaffoldMessenger.of(this.context).showSnackBar(
                              const SnackBar(
                                content: Text(
                                  'Player profile updated successfully.',
                                ),
                                backgroundColor: Colors.green,
                              ),
                            );

                            await searchPlayerAfterEdit(newPhone);
                          } catch (error) {
                            setDialogState(() => saving = false);

                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text(
                                  'Could not update player. Check Firestore permissions. $error',
                                ),
                              ),
                            );
                          }
                        },
                  child: saving
                      ? const SizedBox(
                          height: 18,
                          width: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Text('SAVE CHANGES'),
                ),
              ],
            );
          },
        );
      },
    );

    nameController.dispose();
    phoneEditController.dispose();
    emailController.dispose();
    bgmiController.dispose();
    characterController.dispose();
  }

  Future<void> updatePlayerStatus(
    QueryDocumentSnapshot<Map<String, dynamic>> player,
    String newStatus,
  ) async {
    try {
      await FirebaseFirestore.instance
          .collection('users')
          .doc(player.id)
          .update({
        'accountStatus': newStatus,
        'updatedAt': FieldValue.serverTimestamp(),
      });

      if (!mounted) return;

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Player account status changed to $newStatus.'),
          backgroundColor: Colors.green,
        ),
      );

      await searchPlayer();
    } catch (error) {
      if (!mounted) return;

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not update account status. $error'),
          backgroundColor: red,
        ),
      );
    }
  }


  Future<void> confirmDeletePlayer(
    QueryDocumentSnapshot<Map<String, dynamic>> player,
    String playerName,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: card,
        title: const Text(
          'PERMANENTLY DELETE PLAYER?',
          style: TextStyle(color: Colors.redAccent, fontWeight: FontWeight.w900),
        ),
        content: Text(
          'Delete $playerName permanently?\n\n'
          'This removes the player login account and users profile. '
          'Wallet transactions, PayQ payment records, withdrawal records '
          'and tournament registrations will be retained for audit.\n\n'
          'Player ID: ${player.id}\n\n'
          'This action cannot be undone.',
          style: const TextStyle(color: Colors.white70),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('CANCEL'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.red,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('DELETE PERMANENTLY'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      await deletePlayerAccount(player.id);
    }
  }

  Future<void> deletePlayerAccount(String targetUid) async {
    final adminUser = FirebaseAuth.instance.currentUser;
    if (adminUser == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Admin login required. Please sign in again.')),
      );
      return;
    }

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const AlertDialog(
        backgroundColor: card,
        content: Row(
          children: [
            CircularProgressIndicator(color: red),
            SizedBox(width: 16),
            Expanded(child: Text('Deleting player account...', style: TextStyle(color: Colors.white))),
          ],
        ),
      ),
    );

    HttpClient? client;
    try {
      final idToken = await adminUser.getIdToken(true);
      if (idToken == null || idToken.isEmpty) {
        throw Exception('Admin session expired. Please sign in again.');
      }

      const supabaseUrl = 'https://gvkjiqowoxiwlfcflgwi.supabase.co';
      const functionName = 'super-function';
      const publishableKey = 'sb_publishable_oPUTM8kcPbGlRdDBMAWxIA_8eCgy6AG';

      client = HttpClient();
      client.connectionTimeout = const Duration(seconds: 20);
      final uri = Uri.parse(
        '$supabaseUrl/functions/v1/$functionName?action=delete-player',
      );
      final request = await client.postUrl(uri);
      request.headers.contentType = ContentType.json;
      request.headers.set('apikey', publishableKey);
      request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $idToken');
      request.write(jsonEncode({'targetUid': targetUid}));

      final httpResponse = await request.close().timeout(const Duration(seconds: 45));
      final responseBody = await httpResponse.transform(utf8.decoder).join();
      Map<String, dynamic> result = {};
      try {
        final decoded = jsonDecode(responseBody);
        if (decoded is Map<String, dynamic>) result = decoded;
      } catch (_) {}

      if (!mounted) return;
      Navigator.of(context, rootNavigator: true).pop();

      if (httpResponse.statusCode < 200 ||
          httpResponse.statusCode >= 300 ||
          result['success'] != true) {
        final message = result['error']?.toString() ??
            'Could not delete player. Please try again.';
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(message), backgroundColor: red),
        );
        return;
      }

      setState(() {
        foundPlayers.removeWhere((item) => item.id == targetUid);
        foundRegistrations.removeWhere(
          (item) => item.data()['userId']?.toString() == targetUid,
        );
      });

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Player login and profile deleted. Financial and tournament records were retained.'),
          backgroundColor: Colors.green,
        ),
      );
    } catch (error) {
      if (!mounted) return;
      Navigator.of(context, rootNavigator: true).maybePop();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Delete failed: $error'),
          backgroundColor: red,
        ),
      );
    } finally {
      client?.close(force: true);
    }
  }

  Future<void> searchPlayerAfterEdit(String phone) async {
    phoneController.text = phone;
    await searchPlayer();
  }

  Widget editField(
    String label,
    TextEditingController controller, {
    TextInputType? keyboardType,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 13),
      child: TextFormField(
        controller: controller,
        keyboardType: keyboardType,
        style: const TextStyle(color: Colors.white),
        decoration: InputDecoration(
          labelText: label,
          labelStyle: const TextStyle(color: Colors.white60),
          filled: true,
          fillColor: background,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(9),
            borderSide: const BorderSide(color: Colors.white24),
          ),
           ),
        validator: (value) {
          if (value == null || value.trim().isEmpty) {
            return '$label is required.';
          }

          if (label == 'Email Address' &&
              !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
                  .hasMatch(value.trim())) {
            return 'Enter a valid email address.';
          }

          return null;
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: background,
      appBar: AppBar(
        backgroundColor: card,
        title: const Text(
          'RKAAN ADMIN',
          style: TextStyle(
            fontWeight: FontWeight.w900,
            letterSpacing: 1.2,
          ),
        ),
        actions: [
          IconButton(
            tooltip: 'Logout',
            onPressed: logout,
            icon: const Icon(Icons.logout, color: red),
          ),
        ],
      ),
      body: IndexedStack(
        index: selectedTab,
        children: [
          buildOverview(),
          buildRegistrations(),
          buildPlayerSearch(),
          TournamentManagementScreen(),
          const WalletManagementScreen(),
          const AdminWithdrawalManagementScreen(),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        backgroundColor: card,
        indicatorColor: red.withValues(alpha: 0.2),
        selectedIndex: selectedTab,
        onDestinationSelected: (index) {
          setState(() => selectedTab = index);
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard, color: red),
            label: 'Overview',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment, color: red),
            label: 'Registrations',
          ),
          NavigationDestination(
            icon: Icon(Icons.search),
            selectedIcon: Icon(Icons.search, color: red),
            label: 'Player Search',
          ),
          NavigationDestination(
            icon: Icon(Icons.emoji_events_outlined),
            selectedIcon: Icon(Icons.emoji_events, color: red),
            label: 'Tournaments',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(Icons.account_balance_wallet, color: red),
            label: 'Wallet',
          ),
          NavigationDestination(
            icon: Icon(Icons.payments_outlined),
            selectedIcon: Icon(Icons.payments, color: red),
            label: 'Withdrawals',
          ),
        ],
      ),
    );
  }

  Widget buildOverview() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: collectionStream('users'),
      builder: (context, usersSnapshot) {
        return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: collectionStream('tournament_registrations'),
          builder: (context, registrationsSnapshot) {
            final loading =
                usersSnapshot.connectionState == ConnectionState.waiting ||
                registrationsSnapshot.connectionState ==
                    ConnectionState.waiting;

            if (usersSnapshot.hasError || registrationsSnapshot.hasError) {
              return const Center(
                child: Text(
                  'Could not load dashboard data. Check Firestore rules.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.white70),
                ),
              );
            }

            if (loading) {
              return const Center(
                child: CircularProgressIndicator(color: red),
              );
            }

            final users = usersSnapshot.data?.docs.length ?? 0;
            final registrations =
                registrationsSnapshot.data?.docs.length ?? 0;

            return ListView(
              padding: const EdgeInsets.all(18),
              children: [
                const Text(
                  'DASHBOARD OVERVIEW',
                  style: TextStyle(
                    fontSize: 21,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1,
                  ),
                  ),
                const SizedBox(height: 6),
                const Text(
                  'Welcome to RKAAN ESPORTS administration.',
                  style: TextStyle(color: Colors.white54),
                ),
                const SizedBox(height: 22),
                Row(
                  children: [
                    Expanded(
                      child: statCard(
                        'Registered Players',
                        users.toString(),
                        Icons.people_alt_outlined,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: statCard(
                        'Registrations',
                        registrations.toString(),
                        Icons.assignment_outlined,
                      ),
                    ),
                  ],
                  ),
                const SizedBox(height: 22),
                const Text(
                  'ADMIN TOOLS',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                  ),
                  ),
                const SizedBox(height: 12),
                toolTile(
                  Icons.assignment,
                  'Tournament Registrations',
                  'View players who registered for tournaments',
                  () => setState(() => selectedTab = 1),
                ),
                toolTile(
                  Icons.people,
                  'Player Search',
                  'Find and edit player details',
                  () => setState(() => selectedTab = 2),
                ),
                toolTile(
                  Icons.account_balance_wallet,
                  'Wallet Management',
                  'Credit or debit player wallets and review transactions',
                  () => setState(() => selectedTab = 4),
                ),
                toolTile(
                  Icons.payments,
                  'Withdrawal Management',
                  'Review withdrawal requests and check live player balances',
                  () => setState(() => selectedTab = 5),
                ),
                const SizedBox(height: 20),
                const Text(
                  'LIVE DATA',
                  style: TextStyle(
                    color: Colors.greenAccent,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Dashboard figures are loaded from Firebase Firestore.',
                  style: TextStyle(color: Colors.white54),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Widget buildRegistrations() {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: collectionStream('tournament_registrations'),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'Unable to load registrations. Check your Firestore rules.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.white70),
              ),
            ),
          );
        }

        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(
            child: CircularProgressIndicator(color: red),
          );
        }

        final documents = snapshot.data?.docs ?? [];

        if (documents.isEmpty) {
          return const Center(
            child: Text(
              'No tournament registrations yet.',
              style: TextStyle(color: Colors.white70),
            ),
          );
        }

        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text(
              'TOURNAMENT REGISTRATIONS',
              style: TextStyle(
                fontSize: 19,
                fontWeight: FontWeight.w900,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              '${documents.length} registration(s)',
              style: const TextStyle(color: Colors.white54),
            ),
            const SizedBox(height: 14),
            ...documents.map((document) {
              final data = document.data();

              return Card(
                color: card,
                margin: const EdgeInsets.only(bottom: 12),
                child: ExpansionTile(
                  iconColor: red,
                  collapsedIconColor: Colors.white70,
                  title: Text(
                    data['username']?.toString() ?? 'Unknown Player',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                  subtitle: Text(
                    data['tournamentName']?.toString() ??
                        'Unknown Tournament',
                    style: const TextStyle(color: Colors.white54),
                  ),
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFF303030),
                    child: Icon(Icons.person, color: red),
                  ),
                  childrenPadding:
                      const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  
children: [
  detailRow(
    'Character ID',
    data['characterId']?.toString() ?? 'Not provided',
  ),
  detailRow(
    'Mobile',
    data['mobile']?.toString() ?? 'Not provided',
  ),
  detailRow(
    'Email',
    data['email']?.toString() ?? 'Not provided',
  ),
  detailRow(
    'Mode',
    data['mode']?.toString() ?? 'Not specified',
  ),
  detailRow(
    'Map',
    data['mapName']?.toString() ?? 'Not specified',
  ),
  detailRow(
    'Entry Fee',
    '₹${data['entryFee']?.toString() ?? 'Not specified'}',
  ),
  detailRow(
    'Status',
    data['status']?.toString() ?? 'Pending',
  ),
  detailRow(
    'Registration ID',
    document.id,
  ),
],    
                ),
            );
          }),
        ],
      );
    },
  );
}

Widget buildPlayerSearch() {
  return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
    stream: collectionStream('users'),
    builder: (context, usersSnapshot) {
      if (usersSnapshot.hasError) {
        return const Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              'Unable to load players. Check Firestore rules and admin access.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white70),
            ),
          ),
        );
      }

      if (usersSnapshot.connectionState == ConnectionState.waiting) {
        return const Center(
          child: CircularProgressIndicator(color: red),
        );
      }

      final allPlayers = usersSnapshot.data?.docs ?? [];
      final query = phoneController.text.trim().toLowerCase();
      final queryDigits = normalizePhone(query);

      final players = allPlayers.where((player) {
        if (query.isEmpty) return true;
        final data = player.data();
        final searchable = [
          data['fullName'],
          data['name'],
          getPhone(data),
          data['email'],
          data['bgmiUsername'],
          data['bgmiCharacterId'],
          data['characterId'],
          player.id,
        ].map((value) => value?.toString().toLowerCase() ?? '').join(' ');
        return searchable.contains(query) ||
            (queryDigits.isNotEmpty &&
                normalizePhone(getPhone(data)).contains(queryDigits));
      }).toList()
        ..sort((a, b) {
          final aName = (a.data()['fullName'] ??
                  a.data()['name'] ??
                  '').toString().toLowerCase();
          final bName = (b.data()['fullName'] ??
                  b.data()['name'] ??
                  '').toString().toLowerCase();
          return aName.compareTo(bName);
        });

      return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: collectionStream('tournament_registrations'),
        builder: (context, registrationsSnapshot) {
          final registrations = registrationsSnapshot.data?.docs ?? [];

          return ListView(
            padding: const EdgeInsets.all(18),
            children: [
              const Text(
                'ALL REGISTERED PLAYERS',
                style: TextStyle(
                  fontSize: 21,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 1,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '${allPlayers.length} player account(s) • Live list',
                style: const TextStyle(color: Colors.white54),
              ),
              const SizedBox(height: 18),
              TextField(
                controller: phoneController,
                onChanged: (_) => setState(() {}),
                style: const TextStyle(color: Colors.white),
                decoration: InputDecoration(
                  hintText: 'Search name, mobile, email or BGMI ID',
                  hintStyle: const TextStyle(color: Colors.white38),
                  prefixIcon: const Icon(Icons.search, color: red),
                  suffixIcon: phoneController.text.isEmpty
                      ? null
                      : IconButton(
                          icon: const Icon(Icons.close, color: Colors.white54),
                          onPressed: () {
                            phoneController.clear();
                            setState(() {});
                          },
                        ),
                  filled: true,
                  fillColor: card,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
              const SizedBox(height: 16),
              if (registrationsSnapshot.hasError)
                const Text(
                  'Player list is available, but tournament history could not be loaded.',
                  style: TextStyle(color: Colors.orangeAccent),
                ),
              if (players.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 35),
                  child: Center(
                    child: Text(
                      allPlayers.isEmpty
                          ? 'No player accounts found in the users collection.'
                          : 'No players match your search.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white70),
                    ),
                  ),
                ),
              ...players.map((player) {
                final data = player.data();
                final playerPhone = normalizePhone(getPhone(data));
                final playerRegistrations = registrations.where((registration) {
                  final registrationData = registration.data();
                  final registrationUserId =
                      registrationData['userId']?.toString() ?? '';
                  final registrationPhone = normalizePhone(
                    registrationData['mobile']?.toString() ??
                        registrationData['phone']?.toString() ??
                        '',
                  );
                  return registrationUserId == player.id ||
                      (playerPhone.isNotEmpty &&
                          registrationPhone == playerPhone);
                }).toList();

                final name = data['fullName']?.toString() ??
                    data['name']?.toString() ??
                    'Unknown Player';
                final status = data['accountStatus']?.toString() ?? 'Active';

                return Card(
                  color: card,
                  margin: const EdgeInsets.only(bottom: 12),
                  child: ExpansionTile(
                    iconColor: red,
                    collapsedIconColor: Colors.white70,
                    leading: const CircleAvatar(
                      backgroundColor: Color(0xFF303030),
                      child: Icon(Icons.person, color: red),
                    ),
                    title: Text(
                      name,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    subtitle: Text(
                      '${getPhone(data).isEmpty ? 'No phone' : getPhone(data)} • $status',
                      style: const TextStyle(color: Colors.white54),
                    ),
                    childrenPadding:
                        const EdgeInsets.fromLTRB(16, 0, 16, 16),
                    children: [
                      detailRow('Email', data['email']?.toString() ?? 'Not provided'),
                      detailRow(
                        'BGMI Name',
                        data['bgmiUsername']?.toString() ?? 'Not provided',
                      ),
                      detailRow(
                        'Character ID',
                        data['bgmiCharacterId']?.toString() ??
                            data['characterId']?.toString() ??
                            'Not provided',
                      ),
                      detailRow('Player ID', player.id),
                      detailRow('Registrations', playerRegistrations.length.toString()),
                      Row(
                        children: [
                          const Text(
                            'ACCOUNT STATUS',
                            style: TextStyle(
                              color: Colors.white54,
                              fontSize: 11,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          const Spacer(),
                          Text(
                            status,
                            style: TextStyle(
                              color: status == 'Suspended'
                                  ? Colors.redAccent
                                  : Colors.greenAccent,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          PopupMenuButton<String>(
                            tooltip: 'Change account status',
                            color: card,
                            onSelected: (newStatus) {
                              if (newStatus != status) {
                                updatePlayerStatus(player, newStatus);
                              }
                            },
                            itemBuilder: (context) => const [
                              PopupMenuItem(
                                value: 'Active',
                                child: Text('Set Active', style: TextStyle(color: Colors.white)),
                              ),
                              PopupMenuItem(
                                value: 'Suspended',
                                child: Text('Suspend Player', style: TextStyle(color: Colors.white)),
                              ),
                            ],
                            child: const Icon(Icons.more_vert, color: red),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: ElevatedButton.icon(
                          onPressed: () => editPlayer(player),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: red,
                            foregroundColor: Colors.white,
                          ),
                          icon: const Icon(Icons.edit),
                          label: const Text('EDIT PLAYER'),
                        ),
                      ),
                      const SizedBox(height: 8),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => PlayerDetailsScreen(
                                  player: player,
                                  registrations: playerRegistrations,
                                ),
                              ),
                            );
                          },
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.white,
                            side: const BorderSide(color: red),
                          ),
                          icon: const Icon(Icons.open_in_new),
                          label: const Text('VIEW PLAYER DETAILS'),
                        ),
                      ),
                      const SizedBox(height: 8),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: () => confirmDeletePlayer(player, name),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.redAccent,
                            side: const BorderSide(color: Colors.redAccent),
                          ),
                          icon: const Icon(Icons.delete_forever),
                          label: const Text('DELETE PLAYER ACCOUNT'),
                        ),
                      ),
                    ],
                  ),
                );
              }),
            ],
          );
        },
      );
    },
  );
}

Widget detailRow(String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 115,
            child: Text(
              label,
              style: const TextStyle(
                color: Colors.white54,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }

  Widget statCard(String title, String value, IconData icon) {
  return Container(
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: card,
      borderRadius: BorderRadius.circular(13),
      border: Border.all(color: Colors.white12),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: red, size: 27),
        const SizedBox(height: 15),
        Text(
          value,
          style: const TextStyle(
            fontSize: 27,
            fontWeight: FontWeight.w900,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          title,
          style: const TextStyle(
            color: Colors.white54,
            fontSize: 12,
          ),
        ),
      ],
    ),
  );
}

Widget toolTile(
    IconData icon,
    String title,
    String subtitle,
    VoidCallback onTap,
  ) {
    return Card(
      color: card,
      child: ListTile(
        onTap: onTap,
        leading: Icon(icon, color: red),
        title: Text(
          title,
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        subtitle: Text(
          subtitle,
          style: const TextStyle(color: Colors.white54),
        ),
        trailing: const Icon(
          Icons.arrow_forward_ios,
          size: 15,
          color: Colors.white38,
        ),
      ),
    );
  }
}
