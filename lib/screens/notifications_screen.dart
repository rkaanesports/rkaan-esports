
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  static const Color red = Color(0xFFE50914);
  static const Color background = Color(0xFF090909);
  static const Color card = Color(0xFF191919);

  String selectedFilter = 'All';

  final FirebaseFirestore firestore = FirebaseFirestore.instance;

  String get userId => FirebaseAuth.instance.currentUser?.uid ?? '';

  CollectionReference<Map<String, dynamic>> get notificationRef =>
      firestore
          .collection('users')
          .doc(userId)
          .collection('notifications');

  IconData notificationIcon(String type) {
    switch (type.toLowerCase()) {
      case 'tournament':
        return Icons.emoji_events;
      case 'match':
        return Icons.sports_esports;
      case 'wallet':
        return Icons.account_balance_wallet;
      case 'credit':
        return Icons.add_circle;
      case 'debit':
        return Icons.remove_circle;
      case 'withdrawal':
        return Icons.account_balance;
      case 'room':
        return Icons.meeting_room;
      case 'announcement':
        return Icons.campaign;
      case 'admin':
        return Icons.admin_panel_settings;
      default:
        return Icons.notifications;
    }
  }

  String formatTime(dynamic value) {
    if (value is Timestamp) {
      final date = value.toDate().toLocal();
      final difference = DateTime.now().difference(date);

      if (difference.inSeconds < 60) return 'Just now';
      if (difference.inMinutes < 60) {
        return '${difference.inMinutes} minutes ago';
      }
      if (difference.inHours < 24) {
        return '${difference.inHours} hours ago';
      }
      if (difference.inDays == 1) return 'Yesterday';
      if (difference.inDays < 7) {
        return '${difference.inDays} days ago';
      }

      return '${date.day.toString().padLeft(2, '0')}/'
          '${date.month.toString().padLeft(2, '0')}/'
          '${date.year}';
    }

    return 'Recently';
  }

  Future<void> markRead(
    QueryDocumentSnapshot<Map<String, dynamic>> notification,
  ) async {
    if (notification.data()['read'] == true) return;

    try {
      await notification.reference.update({
        'read': true,
        'readAt': FieldValue.serverTimestamp(),
      });
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not update notification: $error'),
          backgroundColor: red,
        ),
      );
    }
  }

  Future<void> markAllRead(
    List<QueryDocumentSnapshot<Map<String, dynamic>>> notifications,
  ) async {
    final unread = notifications
        .where((notification) =>
            notification.data()['read'] != true)
        .toList();

    if (unread.isEmpty) return;

    try {
      // Firestore batches support a maximum of 500 writes.
      for (var start = 0; start < unread.length; start += 450) {
        final batch = firestore.batch();
        final end = (start + 450).clamp(0, unread.length);

        for (final notification in unread.sublist(start, end)) {
          batch.update(notification.reference, {
            'read': true,
            'readAt': FieldValue.serverTimestamp(),
          });
        }

        await batch.commit();
      }

      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('All notifications marked as read.'),
          backgroundColor: Colors.green,
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not mark all as read: $error'),
          backgroundColor: red,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (userId.isEmpty) {
      return const Scaffold(
        backgroundColor: background,
        body: Center(
          child: Text(
            'Please sign in to view notifications.',
            style: TextStyle(color: Colors.white70),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: background,
      appBar: AppBar(
        backgroundColor: background,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => Navigator.pop(context),
        ),
        title: const Text(
          'NOTIFICATIONS',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w900,
            letterSpacing: 1.3,
          ),
        ),
        actions: [
          PopupMenuButton<String>(
            icon: const Icon(Icons.more_vert),
            color: card,
            onSelected: (value) {
              if (value == 'read') {
                // The live list below handles the operation.
                // The action is performed through the stream builder.
                _markAllFromLatest();
              }
            },
            itemBuilder: (context) => const [
              PopupMenuItem(
                value: 'read',
                child: Text(
                  'Mark all as read',
                  style: TextStyle(color: Colors.white),
                ),
              ),
            ],
          ),
        ],
      ),
      body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: notificationRef.snapshots(),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text(
                  'Could not load notifications. Please check your connection and Firestore rules.',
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

          final notifications = [
            ...?snapshot.data?.docs,
          ];

          notifications.sort((a, b) {
            final aTime = a.data()['createdAt'];
            final bTime = b.data()['createdAt'];

            final aDate = aTime is Timestamp
                ? aTime.millisecondsSinceEpoch
                : 0;
            final bDate = bTime is Timestamp
                ? bTime.millisecondsSinceEpoch
                : 0;

            return bDate.compareTo(aDate);
          });

          final unreadCount = notifications
              .where((n) => n.data()['read'] != true)
              .length;

          final filtered = selectedFilter == 'Unread'
              ? notifications
                  .where((n) => n.data()['read'] != true)
                  .toList()
              : notifications;

          return Column(
            children: [
              _summary(unreadCount),
              _filters(),
              Expanded(
                child: filtered.isEmpty
                    ? _emptyState()
                    : ListView.builder(
                        padding: const EdgeInsets.all(16),
                        itemCount: filtered.length,
                        itemBuilder: (context, index) {
                          final notification = filtered[index];
                          return _notificationCard(notification);
                        },
                      ),
              ),
            ],
          );
        },
      ),
    );
  }

  // Loads the current unread notifications before marking them read.
  Future<void> _markAllFromLatest() async {
    try {
      final result = await notificationRef.get();
      await markAllRead(result.docs);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Could not load notifications: $error'),
          backgroundColor: red,
        ),
      );
    }
  }

  Widget _summary(int unreadCount) {
    return Container(
      margin: const EdgeInsets.all(16),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(15),
        gradient: const LinearGradient(
          colors: [
            Color(0xFF8D0711),
            Color(0xFF31080C),
            Color(0xFF191919),
          ],
        ),
        border: Border.all(color: red.withOpacity(0.5)),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.notifications_active,
            color: Colors.white,
            size: 34,
          ),
          const SizedBox(width: 15),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Your Updates',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  '$unreadCount unread notifications',
                  style: const TextStyle(
                    color: Colors.white70,
                    fontSize: 12,
                  ),
                ),
              ],
            ),
          ),
          Text(
            '$unreadCount',
            style: const TextStyle(
              color: Colors.white,
              fontSize: 28,
              fontWeight: FontWeight.w900,
            ),
          ),
        ],
      ),
    );
  }

  Widget _filters() {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: Row(
        children: [
          _filterButton('All'),
          const SizedBox(width: 10),
          _filterButton('Unread'),
        ],
      ),
    );
  }

  Widget _filterButton(String label) {
    final selected = selectedFilter == label;

    return GestureDetector(
      onTap: () {
        setState(() {
          selectedFilter = label;
        });
      },
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: 22,
          vertical: 10,
        ),
        decoration: BoxDecoration(
          color: selected ? red : card,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: selected ? red : Colors.white24,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: Colors.white,
            fontWeight:
                selected ? FontWeight.bold : FontWeight.normal,
            fontSize: 12,
          ),
        ),
      ),
    );
  }

  Widget _notificationCard(
    QueryDocumentSnapshot<Map<String, dynamic>> notification,
  ) {
    final data = notification.data();
    final isRead = data['read'] == true;

    final title = data['title']?.toString() ?? 'Notification';
    final message = data['message']?.toString() ?? '';
    final type = data['type']?.toString() ?? 'General';
    final time = formatTime(data['createdAt']);

    return GestureDetector(
      onTap: () => markRead(notification),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(15),
        decoration: BoxDecoration(
          color: isRead ? card : const Color(0xFF211518),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: isRead
                ? Colors.white12
                : red.withOpacity(0.65),
          ),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 45,
              height: 45,
              decoration: BoxDecoration(
                color: red.withOpacity(0.14),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                notificationIcon(type),
                color: red,
                size: 24,
              ),
            ),
            const SizedBox(width: 13),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          title,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 13,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                      ),
                      if (!isRead)
                        Container(
                          width: 8,
                          height: 8,
                          decoration: const BoxDecoration(
                            color: red,
                            shape: BoxShape.circle,
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 7),
                  Text(
                    message,
                    style: const TextStyle(
                      color: Colors.white60,
                      fontSize: 11,
                      height: 1.4,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Text(
                        time,
                        style: const TextStyle(
                          color: Colors.white38,
                          fontSize: 10,
                        ),
                      ),
                      const Spacer(),
                      Text(
                        type.toUpperCase(),
                        style: const TextStyle(
                          color: red,
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _emptyState() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(
            Icons.notifications_off_outlined,
            color: Colors.white24,
            size: 65,
          ),
          const SizedBox(height: 15),
          const Text(
            'No Notifications',
            style: TextStyle(
              color: Colors.white,
              fontSize: 17,
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 7),
          const Text(
            'You are all caught up!',
            style: TextStyle(
              color: Colors.white54,
              fontSize: 12,
            ),
          ),
        ],
      ),
    );
  }
}
