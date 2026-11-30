import 'package:flutter/material.dart';

class Header extends StatelessWidget {
  const Header({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 16.0),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: const [
          Text('Overview', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
          CircleAvatar(
            radius: 20,
            backgroundImage: AssetImage('assets/avatar.png'), // placeholder
          ),
        ],
      ),
    );
  }
}
